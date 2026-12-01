import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsuariosService {
  constructor(private readonly prisma: PrismaService) {}

  private omitirSenha<T extends { senha?: string }>(
    usuario: T,
  ): Omit<T, 'senha'> {
    const copia = { ...usuario };
    delete copia.senha;
    return copia;
  }

  private normalizarTelefone(telefone: string): string {
    return telefone.replace(/\D/g, '');
  }

  private candidatosTelefone(telefone: string): string[] {
    const digitos = this.normalizarTelefone(telefone);
    const candidatos = new Set<string>([digitos]);
    if (digitos.length === 10) {
      candidatos.add(
        `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`,
      );
    } else if (digitos.length === 11) {
      candidatos.add(
        `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`,
      );
    }
    return Array.from(candidatos);
  }

  async create(createUsuarioDto: CreateUsuarioDto) {
    const {
      nomeCompleto,
      email,
      cpfCnpj,
      telefone,
      senha,
      receberSms,
      receberEmail,
      receberPush,
    } = createUsuarioDto;

    const telefoneLimpo = this.normalizarTelefone(telefone ?? '');
    if (!/^\d{10,11}$/.test(telefoneLimpo)) {
      throw new BadRequestException(
        'O telefone é obrigatório e deve conter apenas números (DDD + número, entre 10 e 11 dígitos)',
      );
    }

    const usuarioExistente = await this.prisma.usuario.findFirst({
      where: {
        OR: [
          { email },
          { cpfCnpj },
          { telefone: { in: this.candidatosTelefone(telefoneLimpo) } },
        ],
      },
    });

    if (usuarioExistente) {
      const telefoneConflitante =
        Boolean(usuarioExistente.telefone) &&
        this.normalizarTelefone(usuarioExistente.telefone ?? '') ===
          telefoneLimpo;
      if (
        telefoneConflitante &&
        usuarioExistente.email !== email &&
        usuarioExistente.cpfCnpj !== cpfCnpj
      ) {
        throw new ConflictException(
          'O telefone informado já está cadastrado no sistema',
        );
      }
      throw new ConflictException(
        'CPF/CNPJ, Email ou Telefone já cadastrados no sistema',
      );
    }

    if (
      senha.length < 8 ||
      !/[A-Z]/.test(senha) ||
      !/\d/.test(senha) ||
      !/[^A-Za-z0-9]/.test(senha)
    ) {
      throw new BadRequestException(
        'A senha deve conter no mínimo 8 caracteres, pelo menos uma letra maiúscula, um número e um caractere especial.',
      );
    }

    const saltRounds = 10;
    const senhaHash = await bcrypt.hash(senha, saltRounds);

    const novoUsuario = await this.prisma.$transaction(async (tx) => {
      const usuario = await tx.usuario.create({
        data: {
          nomeCompleto,
          email,
          cpfCnpj,
          telefone: telefoneLimpo,
          senha: senhaHash,
          status: 'ATIVO',
          receberSms: Boolean(receberSms),
          receberEmail: Boolean(receberEmail),
          receberPush: Boolean(receberPush),
        },
      });

      const numeroConta = `${Math.floor(100000 + Math.random() * 900000)}-${Math.floor(Math.random() * 10)}`;
      const conta = await tx.conta.create({
        data: {
          agencia: '0001',
          numeroConta,
          saldo: 0.0,
          limiteDiarioPix: 1000.0,
          status: 'ATIVA',
        },
      });

      await tx.usuarioConta.create({
        data: {
          usuarioId: usuario.usuarioId,
          contaId: conta.contaId,
          papel: 'TITULAR',
        },
      });

      await tx.logAtividade.create({
        data: {
          acao: 'CRIACAO DE USUARIO',
          usuarioId: usuario.usuarioId,
        },
      });

      return usuario;
    });

    return this.omitirSenha(novoUsuario);
  }

  async update(id: string, updateUsuarioDto: UpdateUsuarioDto) {
    const usuarioExiste = await this.prisma.usuario.findFirst({
      where: {
        usuarioId: id,
        status: 'ATIVO',
      },
    });

    if (!usuarioExiste) {
      throw new NotFoundException('Usuário não encontrado ou inativo');
    }

    if (updateUsuarioDto.email) {
      const emailEmUso = await this.prisma.usuario.findFirst({
        where: {
          email: updateUsuarioDto.email,
          usuarioId: { not: id },
        },
      });

      if (emailEmUso) {
        throw new ConflictException(
          'O e-mail informado já está em uso por outro usuário',
        );
      }
    }

    if (updateUsuarioDto.telefone !== undefined) {
      const telefoneLimpo = this.normalizarTelefone(updateUsuarioDto.telefone);
      if (!/^\d{10,11}$/.test(telefoneLimpo)) {
        throw new BadRequestException(
          'O telefone deve conter apenas números (DDD + número, entre 10 e 11 dígitos)',
        );
      }

      const telefoneEmUso = await this.prisma.usuario.findFirst({
        where: {
          telefone: { in: this.candidatosTelefone(telefoneLimpo) },
          usuarioId: { not: id },
        },
      });

      if (telefoneEmUso) {
        throw new ConflictException(
          'O telefone informado já está em uso por outro usuário',
        );
      }

      updateUsuarioDto.telefone = telefoneLimpo;
    }

    if (updateUsuarioDto.senha) {
      if (
        updateUsuarioDto.senha.length < 8 ||
        !/[A-Z]/.test(updateUsuarioDto.senha) ||
        !/\d/.test(updateUsuarioDto.senha) ||
        !/[^A-Za-z0-9]/.test(updateUsuarioDto.senha)
      ) {
        throw new BadRequestException(
          'A senha deve conter no mínimo 8 caracteres, pelo menos uma letra maiúscula, um número e um caractere especial.',
        );
      }
      updateUsuarioDto.senha = await bcrypt.hash(updateUsuarioDto.senha, 10);
    }

    const emailAlterado =
      typeof updateUsuarioDto.email === 'string' &&
      updateUsuarioDto.email.trim().toLowerCase() !==
        usuarioExiste.email.trim().toLowerCase();

    const usuarioAtualizado = await this.prisma.$transaction(async (tx) => {
      const usuario = await tx.usuario.update({
        where: { usuarioId: id },
        data: updateUsuarioDto,
      });

      if (emailAlterado && tx.chavePix?.updateMany) {
        const desativadas = await tx.chavePix.updateMany({
          where: {
            tipoChave: 'EMAIL',
            valorChave: {
              equals: usuarioExiste.email,
              mode: 'insensitive',
            },
            status: { in: ['ATIVA', 'SUSPENSA'] },
            conta: {
              usuarios: {
                some: { usuarioId: id },
              },
            },
          },
          data: { status: 'INATIVA' },
        });

        if (desativadas.count > 0) {
          await tx.logAtividade.create({
            data: {
              acao: 'INATIVACAO DE CHAVE PIX: EMAIL',
              usuarioId: usuario.usuarioId,
            },
          });
        }
      }

      await tx.logAtividade.create({
        data: {
          acao: 'ATUALIZACAO DE USUARIO',
          usuarioId: usuario.usuarioId,
        },
      });

      return usuario;
    });

    return this.omitirSenha(usuarioAtualizado);
  }

  async remove(id: string) {
    const usuarioExiste = await this.prisma.usuario.findFirst({
      where: {
        usuarioId: id,
        status: 'ATIVO',
      },
      include: {
        contas: {
          include: {
            conta: true,
          },
        },
      },
    });

    if (!usuarioExiste) {
      throw new NotFoundException('Usuário não encontrado ou já inativo');
    }

    const possuiSaldoPendente = usuarioExiste.contas.some(
      (vinculo) => Number(vinculo.conta.saldo) !== 0,
    );

    if (possuiSaldoPendente) {
      throw new BadRequestException(
        'Não é possível inativar o usuário: existem contas com saldo pendente.',
      );
    }

    await this.prisma.$transaction([
      this.prisma.usuario.update({
        where: { usuarioId: id },
        data: { status: 'INATIVO' },
      }),
      this.prisma.logAtividade.create({
        data: {
          usuarioId: id,
          acao: 'INATIVACAO DE USUARIO',
        },
      }),
    ]);

    return { mensagem: 'Usuário inativado com sucesso' };
  }

  async findAll() {
    const usuarios = await this.prisma.usuario.findMany({
      where: {
        status: 'ATIVO',
      },
    });
    return usuarios.map((usuario) => this.omitirSenha(usuario));
  }

  async findOne(id: string) {
    const usuario = await this.prisma.usuario.findFirst({
      where: {
        usuarioId: id,
      },
    });

    if (!usuario) {
      throw new NotFoundException('Usuário não encontrado');
    }

    if (usuario.status === 'BLOQUEADO') {
      throw new ForbiddenException(
        'Acesso bloqueado: Usuário ou conta bloqueada por suspeita de fraude.',
      );
    }

    if (usuario.status !== 'ATIVO') {
      throw new NotFoundException('Usuário inativo');
    }

    return this.omitirSenha(usuario);
  }

  async listarLogs(usuarioId: string, page: number, limit: number) {
    const paginaAtual = Math.max(1, page);
    const itensPorPagina = Math.min(Math.max(1, limit), 100);

    const [dados, total] = await Promise.all([
      this.prisma.logAtividade.findMany({
        where: { usuarioId },
        orderBy: { dataHora: 'desc' },
        skip: (paginaAtual - 1) * itensPorPagina,
        take: itensPorPagina,
      }),
      this.prisma.logAtividade.count({ where: { usuarioId } }),
    ]);

    return {
      dados,
      meta: {
        total,
        pagina: paginaAtual,
        limite: itensPorPagina,
        totalPaginas: Math.ceil(total / itensPorPagina),
      },
    };
  }

  private ajustarFimDoDia(data: string): Date {
    if (data.includes('T')) {
      return new Date(data);
    }
    return new Date(`${data}T23:59:59.999Z`);
  }

  async gerarRelatorioTransacoes(
    usuarioIdRota: string,
    usuarioIdLogado: string,
    dataInicio?: string,
    dataFim?: string,
  ) {
    if (usuarioIdRota !== usuarioIdLogado) {
      throw new ForbiddenException(
        'Você só pode gerar o relatório do seu próprio usuário',
      );
    }

    const usuario = await this.prisma.usuario.findFirst({
      where: { usuarioId: usuarioIdRota, status: 'ATIVO' },
      include: { contas: { select: { contaId: true } } },
    });

    if (!usuario) {
      throw new ForbiddenException('Usuário não encontrado ou inativo');
    }

    const dataFiltro: { gte?: Date; lte?: Date } = {};
    if (dataInicio) {
      dataFiltro.gte = new Date(dataInicio);
    }
    if (dataFim) {
      dataFiltro.lte = this.ajustarFimDoDia(dataFim);
    }

    if (dataFiltro.gte && dataFiltro.lte && dataFiltro.lte < dataFiltro.gte) {
      throw new BadRequestException(
        'dataFim não pode ser anterior a dataInicio.',
      );
    }

    const contaIds = usuario.contas.map((vinculo) => vinculo.contaId);
    const filtroPeriodo: Prisma.TransacaoPixWhereInput =
      Object.keys(dataFiltro).length > 0
        ? {
            OR: [
              { dataEfetivacao: dataFiltro },
              { dataAgendamento: dataFiltro },
            ],
          }
        : {};

    const whereSaidas: Prisma.TransacaoPixWhereInput = {
      contaOrigemId: { in: contaIds },
      status: 'EFETIVADA',
      ...filtroPeriodo,
    };

    const whereEntradas: Prisma.TransacaoPixWhereInput = {
      contaDestinoId: { in: contaIds },
      status: 'EFETIVADA',
      ...filtroPeriodo,
    };

    const whereConsolidado: Prisma.TransacaoPixWhereInput = {
      OR: [
        { contaOrigemId: { in: contaIds } },
        { contaDestinoId: { in: contaIds }, status: 'EFETIVADA' },
      ],
      ...(Object.keys(filtroPeriodo).length > 0
        ? { AND: [filtroPeriodo] }
        : {}),
    };

    const [saidas, entradas, quantidadeTransacoes, transacoes] =
      await Promise.all([
        this.prisma.transacaoPix.aggregate({
          _sum: { valor: true },
          where: whereSaidas,
        }),
        this.prisma.transacaoPix.aggregate({
          _sum: { valor: true },
          where: whereEntradas,
        }),
        this.prisma.transacaoPix.count({
          where: {
            ...whereConsolidado,
            status: 'EFETIVADA',
          },
        }),
        this.prisma.transacaoPix.findMany({
          where: whereConsolidado,
          include: {
            contaOrigem: {
              select: { contaId: true, agencia: true, numeroConta: true },
            },
            contaDestino: {
              select: { contaId: true, agencia: true, numeroConta: true },
            },
            usuarioSolicitante: {
              select: { usuarioId: true, nomeCompleto: true },
            },
          },
          orderBy: [
            { dataEfetivacao: { sort: 'desc', nulls: 'last' } },
            { dataAgendamento: 'desc' },
          ],
        }),
      ]);

    const zero = new Prisma.Decimal(0);
    const totalEnviado = saidas._sum.valor ?? zero;
    const totalRecebido = entradas._sum.valor ?? zero;

    return {
      usuarioId: usuario.usuarioId,
      periodo: {
        dataInicio: dataInicio ?? null,
        dataFim: dataFim ?? null,
      },
      resumo: {
        totalEnviado: totalEnviado.toNumber(),
        totalRecebido: totalRecebido.toNumber(),
        totalEntradas: totalRecebido.toNumber(),
        totalSaidas: totalEnviado.toNumber(),
        balancoPeriodo: totalRecebido.minus(totalEnviado).toNumber(),
        quantidadeTransacoes,
      },
      transacoes: transacoes.map((t) => ({
        transacaoId: t.transacaoId,
        valor: Number(t.valor),
        tipoOperacao: t.tipoOperacao,
        direcao: contaIds.includes(t.contaOrigemId ?? '') ? 'SAIDA' : 'ENTRADA',
        status: t.status,
        chavePixUtilizada: t.chavePixUtilizada,
        dataEfetivacao: t.dataEfetivacao,
        dataAgendamento: t.dataAgendamento,
        contaOrigemId: t.contaOrigemId,
        contaDestinoId: t.contaDestinoId,
        contaOrigem: t.contaOrigem,
        contaDestino: t.contaDestino,
        usuarioSolicitante: t.usuarioSolicitante,
      })),
    };
  }
}
