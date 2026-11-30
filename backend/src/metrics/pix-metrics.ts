import { HttpException } from '@nestjs/common';
import { Counter, Gauge, Histogram, Registry } from 'prom-client';
import { PrismaService } from '../prisma/prisma.service';

export const pixRegistry = new Registry();
const resultados = new Counter({
  name: 'pix_operacoes_total',
  help: 'Operações PIX por tipo e resultado',
  labelNames: ['tipo', 'resultado', 'motivo'],
  registers: [pixRegistry],
});
const duracao = new Histogram({
  name: 'pix_operacao_duracao_seconds',
  help: 'Duração das operações PIX em segundos',
  labelNames: ['tipo'],
  registers: [pixRegistry],
});

type Tipo =
  'transferencia' | 'recebimento' | 'agendado' | 'cancelamento' | 'estorno';
export function medirPix(tipo: Tipo): MethodDecorator {
  return (_target, _key, descriptor: PropertyDescriptor) => {
    const original = descriptor.value as (
      ...args: unknown[]
    ) => Promise<unknown>;
    descriptor.value = async function (this: unknown, ...args: unknown[]) {
      const fim = duracao.startTimer({ tipo });
      try {
        const resultado: unknown = await original.apply(this, args);
        if (resultado != null) {
          const statusTransacao = (resultado as { status?: string }).status;
          const status =
            statusTransacao === 'FALHA'
              ? 'falha'
              : statusTransacao === 'PENDENTE'
                ? 'pendente'
                : statusTransacao === 'CANCELADA'
                  ? 'cancelada'
                  : 'efetivada';
          resultados.inc({
            tipo,
            resultado: status,
            motivo: status === 'falha' ? 'regra_negocio' : 'nenhum',
          });
        }
        return resultado;
      } catch (erro) {
        const motivo =
          erro instanceof HttpException
            ? erro.getStatus() < 500
              ? 'rejeitada'
              : 'erro_interno'
            : 'erro_interno';
        resultados.inc({ tipo, resultado: 'falha', motivo });
        throw erro;
      } finally {
        fim();
      }
    };
    return descriptor;
  };
}

export function registrarAgendamentos(prisma: PrismaService) {
  new Gauge({
    name: 'pix_agendamentos_pendentes',
    help: 'Quantidade de PIX agendados pendentes e atrasados',
    labelNames: ['situacao'],
    registers: [pixRegistry],
    async collect() {
      const agora = new Date();
      const [pendentes, atrasados] = await Promise.all([
        prisma.transacaoPix.count({
          where: { status: 'PENDENTE', dataAgendamento: { not: null } },
        }),
        prisma.transacaoPix.count({
          where: { status: 'PENDENTE', dataAgendamento: { lte: agora } },
        }),
      ]);
      this.set({ situacao: 'todos' }, pendentes);
      this.set({ situacao: 'atrasados' }, atrasados);
    },
  });
}
