import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { ContaService } from '../conta/conta.service';

import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    AuthService.limparTentativasFalhas();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: {},
        },
        {
          provide: JwtService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

describe('login administrativo', () => {
  it('rejeita as credenciais fixas quando não há administrador cadastrado', async () => {
    const prisma = {
      usuario: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      {} as JwtService,
    );
    await expect(
      service.adminLogin({ identificador: 'admin', senha: 'admin123' }),
    ).rejects.toThrow('Credenciais de administrador inválidas');
    expect(prisma.usuario.create).not.toHaveBeenCalled();
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });
});

describe('bloqueio de conta após 5 tentativas de senha incorretas', () => {
  let senhaHash: string;

  beforeAll(async () => {
    senhaHash = await bcrypt.hash('SenhaCorreta123!', 4);
  });

  beforeEach(() => {
    AuthService.limparTentativasFalhas();
  });

  function criarContextoTeste() {
    let statusUsuario = 'ATIVO';
    let statusConta = 'ATIVA';
    const logs: { acao: string; dataHora: Date }[] = [];

    const prisma = {
      usuario: {
        findFirst: jest.fn().mockImplementation(() =>
          Promise.resolve({
            usuarioId: 'u-bloqueio-1',
            nomeCompleto: 'Cliente Teste',
            email: 'cliente@pixgc.com',
            cpfCnpj: '12345678900',
            telefone: '11999999999',
            senha: senhaHash,
            status: statusUsuario,
            papelSistema: 'USUARIO',
            receberSms: false,
            receberEmail: false,
            receberPush: false,
            contas: [
              {
                contaId: 'c-bloqueio-1',
                papel: 'TITULAR',
                conta: {
                  contaId: 'c-bloqueio-1',
                  agencia: '0001',
                  numeroConta: '123456-7',
                  saldo: 150,
                  limiteDiarioPix: 1000,
                  status: statusConta,
                  usuarios: [
                    {
                      papel: 'TITULAR',
                      usuario: { nomeCompleto: 'Cliente Teste' },
                    },
                  ],
                },
              },
            ],
          }),
        ),
        findUnique: jest
          .fn()
          .mockResolvedValue({ usuarioId: 'admin-1', papelSistema: 'ADMIN' }),
        update: jest
          .fn()
          .mockImplementation(({ data }: { data: { status: string } }) => {
            statusUsuario = data.status;
            return Promise.resolve({
              usuarioId: 'u-bloqueio-1',
              status: statusUsuario,
            });
          }),
      },
      conta: {
        findUnique: jest.fn().mockImplementation(() =>
          Promise.resolve({
            contaId: 'c-bloqueio-1',
            status: statusConta,
            usuarios: [{ usuarioId: 'u-bloqueio-1', papel: 'TITULAR' }],
          }),
        ),
        update: jest
          .fn()
          .mockImplementation(({ data }: { data: { status: string } }) => {
            statusConta = data.status;
            return Promise.resolve({
              contaId: 'c-bloqueio-1',
              status: statusConta,
            });
          }),
        updateMany: jest
          .fn()
          .mockImplementation(({ data }: { data: { status: string } }) => {
            statusConta = data.status;
            return Promise.resolve({ count: 1 });
          }),
      },
      usuarioConta: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      transacaoPix: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      logAtividade: {
        create: jest
          .fn()
          .mockImplementation(({ data }: { data: { acao: string } }) => {
            logs.unshift({ acao: data.acao, dataHora: new Date() });
            return Promise.resolve({});
          }),
        findMany: jest
          .fn()
          .mockImplementation(() => Promise.resolve(logs.slice(0, 5))),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(
      (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma),
    );

    const jwt = {
      sign: jest.fn().mockReturnValue('jwt-token-valido'),
    };

    const authService = new AuthService(
      prisma as unknown as PrismaService,
      jwt as unknown as JwtService,
    );
    const contaService = new ContaService(prisma as unknown as PrismaService);

    return {
      prisma,
      authService,
      contaService,
      obterStatus: () => ({ statusUsuario, statusConta }),
    };
  }

  it('bloqueia a conta e o usuário na 5ª tentativa de senha errada e só permite entrar após desbloqueio pelo admin', async () => {
    const { prisma, authService, contaService, obterStatus } =
      criarContextoTeste();

    for (let tentativa = 1; tentativa <= 4; tentativa++) {
      await expect(
        authService.login({
          identificador: 'cliente@pixgc.com',
          senha: 'SenhaErrada!',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(obterStatus()).toEqual({
        statusUsuario: 'ATIVO',
        statusConta: 'ATIVA',
      });
    }

    await expect(
      authService.login({
        identificador: 'cliente@pixgc.com',
        senha: 'SenhaErrada!',
      }),
    ).rejects.toThrow(
      'Conta bloqueada por segurança após 5 tentativas de senha incorretas. O desbloqueio só pode ser realizado no painel do administrador.',
    );

    expect(obterStatus()).toEqual({
      statusUsuario: 'BLOQUEADO',
      statusConta: 'BLOQUEADA',
    });
    expect(prisma.transacaoPix.updateMany).toHaveBeenCalledWith({
      where: {
        contaOrigemId: { in: ['c-bloqueio-1'] },
        status: 'PENDENTE',
      },
      data: { status: 'CANCELADA' },
    });

    // Mesmo informando a senha correta, continua bloqueado até o Admin desbloquear
    await expect(
      authService.login({
        identificador: 'cliente@pixgc.com',
        senha: 'SenhaCorreta123!',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Desbloqueio via serviço administrativo (painel admin)
    await contaService.desbloquearConta('c-bloqueio-1', {
      usuarioId: 'admin-1',
      motivo: 'Validação concluída pelo administrador',
    });

    expect(obterStatus()).toEqual({
      statusUsuario: 'ATIVO',
      statusConta: 'ATIVA',
    });

    // Após desbloqueio no painel admin, o login volta a funcionar normalmente
    const loginSucesso = await authService.login({
      identificador: 'cliente@pixgc.com',
      senha: 'SenhaCorreta123!',
    });
    expect(loginSucesso.access_token).toBe('jwt-token-valido');
  });

  it('zera a contagem de tentativas falhas quando o usuário acerta a senha antes da 5ª tentativa', async () => {
    const { authService, obterStatus } = criarContextoTeste();

    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      await expect(
        authService.login({
          identificador: 'cliente@pixgc.com',
          senha: 'SenhaErrada!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    }

    const loginOk = await authService.login({
      identificador: 'cliente@pixgc.com',
      senha: 'SenhaCorreta123!',
    });
    expect(loginOk.access_token).toBe('jwt-token-valido');

    // Duas novas falhas não devem atingir 5, pois o contador foi reiniciado no login com sucesso
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
      await expect(
        authService.login({
          identificador: 'cliente@pixgc.com',
          senha: 'SenhaErrada!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    }

    expect(obterStatus()).toEqual({
      statusUsuario: 'ATIVO',
      statusConta: 'ATIVA',
    });
  });
});
