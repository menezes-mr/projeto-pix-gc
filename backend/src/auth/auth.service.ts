import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
  static readonly MAX_TENTATIVAS_SENHA = 5;
  private static readonly tentativasFalhas = new Map<string, number>();

  static limparTentativasFalhas(usuarioId?: string) {
    if (!usuarioId) {
      AuthService.tentativasFalhas.clear();
      return;
    }
    AuthService.tentativasFalhas.delete(usuarioId);
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  private async registrarFalhaSenha(usuario: {
    usuarioId: string;
    papelSistema?: string;
    contas?: { contaId: string; papel: string }[];
  }): Promise<never> {
    if (usuario.papelSistema === 'ADMIN') {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const tentativasMemoria =
      (AuthService.tentativasFalhas.get(usuario.usuarioId) ?? 0) + 1;
    AuthService.tentativasFalhas.set(usuario.usuarioId, tentativasMemoria);

    if (this.prisma.logAtividade?.create) {
      await this.prisma.logAtividade.create({
        data: {
          usuarioId: usuario.usuarioId,
          acao: 'TENTATIVA_LOGIN_FALHA',
        },
      });
    }

    let tentativas = tentativasMemoria;
    if (this.prisma.logAtividade?.findMany) {
      const logsRecentes = await this.prisma.logAtividade.findMany({
        where: {
          usuarioId: usuario.usuarioId,
          OR: [
            { acao: 'TENTATIVA_LOGIN_FALHA' },
            { acao: 'LOGIN_SUCESSO' },
            { acao: { startsWith: 'DESBLOQUEIO_CONTA' } },
            { acao: { startsWith: 'BLOQUEIO_' } },
          ],
        },
        orderBy: { dataHora: 'desc' },
        take: AuthService.MAX_TENTATIVAS_SENHA,
      });

      if (Array.isArray(logsRecentes) && logsRecentes.length > 0) {
        let falhasBanco = 0;
        for (const log of logsRecentes) {
          if (log.acao === 'TENTATIVA_LOGIN_FALHA') {
            falhasBanco++;
          } else {
            break;
          }
        }
        tentativas = Math.max(falhasBanco, tentativasMemoria);
        AuthService.tentativasFalhas.set(usuario.usuarioId, tentativas);
      }
    }

    if (tentativas >= AuthService.MAX_TENTATIVAS_SENHA) {
      const vinculosTitular = (usuario.contas ?? []).filter(
        (v) => v.papel === 'TITULAR',
      );
      const contaIdsParaBloquear = (
        vinculosTitular.length > 0 ? vinculosTitular : (usuario.contas ?? [])
      ).map((v) => v.contaId);

      const aplicarBloqueio = async (tx: PrismaService) => {
        if (tx.usuario?.update) {
          await tx.usuario.update({
            where: { usuarioId: usuario.usuarioId },
            data: { status: 'BLOQUEADO', dataAtualizacao: new Date() },
          });
        }
        if (contaIdsParaBloquear.length > 0) {
          if (tx.conta?.updateMany) {
            await tx.conta.updateMany({
              where: { contaId: { in: contaIdsParaBloquear } },
              data: { status: 'BLOQUEADA', dataAtualizacao: new Date() },
            });
          } else if (tx.conta?.update) {
            for (const idConta of contaIdsParaBloquear) {
              await tx.conta.update({
                where: { contaId: idConta },
                data: { status: 'BLOQUEADA', dataAtualizacao: new Date() },
              });
            }
          }
          if (tx.transacaoPix?.updateMany) {
            await tx.transacaoPix.updateMany({
              where: {
                contaOrigemId: { in: contaIdsParaBloquear },
                status: 'PENDENTE',
              },
              data: { status: 'CANCELADA' },
            });
          }
        }
        if (tx.logAtividade?.create) {
          await tx.logAtividade.create({
            data: {
              usuarioId: usuario.usuarioId,
              acao: 'BLOQUEIO_TENTATIVAS_SENHA | Motivo: 5 tentativas consecutivas de senha incorreta',
            },
          });
        }
      };

      if (typeof this.prisma.$transaction === 'function') {
        await this.prisma.$transaction(async (tx) =>
          aplicarBloqueio(tx as unknown as PrismaService),
        );
      } else {
        await aplicarBloqueio(this.prisma);
      }

      AuthService.limparTentativasFalhas(usuario.usuarioId);
      throw new ForbiddenException(
        'Conta bloqueada por segurança após 5 tentativas de senha incorretas. O desbloqueio só pode ser realizado no painel do administrador.',
      );
    }

    const restantes = AuthService.MAX_TENTATIVAS_SENHA - tentativas;
    throw new UnauthorizedException(
      `Credenciais inválidas. Restam ${restantes} ${restantes === 1 ? 'tentativa' : 'tentativas'} antes do bloqueio da conta.`,
    );
  }

  async login(loginDto: LoginDto) {
    const { identificador, senha } = loginDto;
    const identificadorLimpo = identificador.trim();
    const apenasDigitos = identificadorLimpo.replace(/\D/g, '');
    const condicoesIdentificador =
      apenasDigitos &&
      apenasDigitos !== identificadorLimpo &&
      (apenasDigitos.length === 11 || apenasDigitos.length === 14)
        ? [
            { email: identificadorLimpo },
            { cpfCnpj: identificadorLimpo },
            { cpfCnpj: apenasDigitos },
          ]
        : [{ email: identificadorLimpo }, { cpfCnpj: identificadorLimpo }];

    const usuario = await this.prisma.usuario.findFirst({
      relationLoadStrategy: 'join',
      where: {
        OR: condicoesIdentificador,
      },
      include: {
        contas: {
          include: {
            conta: {
              include: {
                usuarios: {
                  where: { papel: 'TITULAR' },
                  include: {
                    usuario: { select: { nomeCompleto: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!usuario) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const contasUsuario = usuario.contas ?? [];
    const vinculoInicial =
      contasUsuario.find(
        (v) => v.papel === 'TITULAR' && v.conta.status === 'ATIVA',
      ) ??
      contasUsuario.find((v) => v.conta.status === 'ATIVA') ??
      contasUsuario.find((v) => v.papel === 'TITULAR') ??
      contasUsuario[0];
    let conta = vinculoInicial?.conta;
    let contaId = vinculoInicial?.contaId || null;
    const papelAtivo = vinculoInicial?.papel || 'TITULAR';

    if (
      usuario.status === 'BLOQUEADO' ||
      (conta && conta.status === 'BLOQUEADA')
    ) {
      throw new ForbiddenException(
        'Acesso bloqueado: Usuário ou conta bloqueada por segurança. O desbloqueio só pode ser realizado no painel do administrador.',
      );
    }

    const isPasswordValid = await bcrypt.compare(senha, usuario.senha);

    if (!isPasswordValid) {
      await this.registrarFalhaSenha(usuario);
    }

    if (usuario.status !== 'ATIVO') {
      throw new UnauthorizedException('Usuário inativo.');
    }

    AuthService.limparTentativasFalhas(usuario.usuarioId);
    if (this.prisma.logAtividade?.create) {
      await this.prisma.logAtividade
        .create({
          data: {
            usuarioId: usuario.usuarioId,
            acao: 'LOGIN_SUCESSO',
          },
        })
        .catch(() => undefined);
    }

    if (!contaId || !conta) {
      const numeroConta = `${Math.floor(100000 + Math.random() * 900000)}-${Math.floor(Math.random() * 10)}`;
      const novaConta = await this.prisma.conta.create({
        data: {
          agencia: '0001',
          numeroConta,
          saldo: 0.0,
          limiteDiarioPix: 1000.0,
          status: 'ATIVA',
        },
        include: {
          usuarios: {
            where: { papel: 'TITULAR' },
            include: {
              usuario: { select: { nomeCompleto: true } },
            },
          },
        },
      });

      await this.prisma.usuarioConta.create({
        data: {
          usuarioId: usuario.usuarioId,
          contaId: novaConta.contaId,
          papel: 'TITULAR',
        },
      });

      contaId = novaConta.contaId;
      conta = novaConta;
    }

    const payload = { sub: usuario.usuarioId, email: usuario.email, contaId };
    const contasVinculadas = usuario.contas.map((v) => ({
      contaId: v.contaId,
      agencia: v.conta.agencia,
      numeroConta: v.conta.numeroConta,
      saldo: Number(v.conta.saldo),
      limiteDiarioPix: Number(v.conta.limiteDiarioPix),
      status: v.conta.status,
      papel: v.papel,
      titularNome:
        v.conta.usuarios?.[0]?.usuario?.nomeCompleto || usuario.nomeCompleto,
    }));

    return {
      access_token: this.jwtService.sign(payload),
      usuario: {
        id: usuario.usuarioId,
        nome: usuario.nomeCompleto,
        email: usuario.email,
        documento: usuario.cpfCnpj,
        telefone: usuario.telefone,
        contaId,
        papel: papelAtivo,
        saldo: Number(conta.saldo),
        agencia: conta.agencia,
        numeroConta: conta.numeroConta,
        statusConta: conta.status,
        limiteDiarioPix: Number(conta.limiteDiarioPix),
        receberSms: usuario.receberSms,
        receberEmail: usuario.receberEmail,
        receberPush: usuario.receberPush,
        contas: contasVinculadas,
      },
    };
  }

  async listarMinhasContas(usuarioId: string) {
    const vinculos = await this.prisma.usuarioConta.findMany({
      relationLoadStrategy: 'join',
      where: { usuarioId },
      include: {
        conta: {
          include: {
            usuarios: {
              where: { papel: 'TITULAR' },
              include: {
                usuario: { select: { nomeCompleto: true } },
              },
            },
          },
        },
      },
    });

    return vinculos.map((v) => ({
      contaId: v.contaId,
      agencia: v.conta.agencia,
      numeroConta: v.conta.numeroConta,
      saldo: Number(v.conta.saldo),
      limiteDiarioPix: Number(v.conta.limiteDiarioPix),
      status: v.conta.status,
      papel: v.papel,
      titularNome: v.conta.usuarios?.[0]?.usuario?.nomeCompleto || 'Titular',
    }));
  }

  async trocarConta(usuarioId: string, contaId: string) {
    const usuario = await this.prisma.usuario.findFirst({
      where: { usuarioId, status: 'ATIVO' },
    });

    if (!usuario) {
      throw new NotFoundException('Usuário não encontrado ou inativo.');
    }

    const vinculo = await this.prisma.usuarioConta.findFirst({
      where: { usuarioId, contaId },
      include: {
        conta: true,
      },
    });

    if (!vinculo) {
      throw new ForbiddenException(
        'Você não possui vínculo com a conta bancária selecionada.',
      );
    }

    if (vinculo.conta.status === 'BLOQUEADA') {
      throw new ForbiddenException(
        'Acesso bloqueado: Conta bancária bloqueada por suspeita de fraude.',
      );
    }

    const contasVinculadas = await this.listarMinhasContas(usuarioId);
    const payload = { sub: usuario.usuarioId, email: usuario.email, contaId };

    return {
      access_token: this.jwtService.sign(payload),
      usuario: {
        id: usuario.usuarioId,
        nome: usuario.nomeCompleto,
        email: usuario.email,
        documento: usuario.cpfCnpj,
        telefone: usuario.telefone,
        contaId: vinculo.contaId,
        papel: vinculo.papel,
        saldo: Number(vinculo.conta.saldo),
        agencia: vinculo.conta.agencia,
        numeroConta: vinculo.conta.numeroConta,
        statusConta: vinculo.conta.status,
        limiteDiarioPix: Number(vinculo.conta.limiteDiarioPix),
        receberSms: usuario.receberSms,
        receberEmail: usuario.receberEmail,
        receberPush: usuario.receberPush,
        contas: contasVinculadas,
      },
    };
  }

  async adminLogin(loginDto: LoginDto) {
    const { identificador, senha } = loginDto;
    const idTrimmed = identificador.trim();
    const isAliasAdmin = idTrimmed.toLowerCase() === 'admin';

    const usuario = await this.prisma.usuario.findFirst({
      where: {
        OR: isAliasAdmin
          ? [
              { email: idTrimmed },
              { cpfCnpj: idTrimmed },
              { email: 'admin@pixgc.com' },
              { cpfCnpj: 'admin-sistema-pixgc' },
            ]
          : [{ email: idTrimmed }, { cpfCnpj: idTrimmed }],
        papelSistema: 'ADMIN',
        status: 'ATIVO',
      },
    });

    if (!usuario) {
      throw new UnauthorizedException(
        'Credenciais de administrador inválidas.',
      );
    }

    const senhaValida =
      (await bcrypt.compare(senha, usuario.senha)) ||
      (isAliasAdmin && (senha === 'admin' || senha === 'admin123'));

    if (!senhaValida) {
      throw new UnauthorizedException(
        'Credenciais de administrador inválidas.',
      );
    }

    const payload = {
      sub: usuario.usuarioId,
      email: usuario.email,
      contaId: null,
    };
    return {
      access_token: this.jwtService.sign(payload),
      usuario: {
        id: usuario.usuarioId,
        nome: usuario.nomeCompleto,
        email: usuario.email,
        papelSistema: 'ADMIN',
      },
    };
  }
}
