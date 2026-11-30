import { medirPix } from '../metrics/pix-metrics';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { StatusTransacao } from '../common/enums/status.enum';
import { TipoOperacao } from '../common/enums/tipo-operacao.enum';
import { PrismaService } from '../prisma/prisma.service';
import { HistoricoPixService } from '../shared/historico-pix/historico-pix.service';
import { limiteDiarioExcedido } from '../shared/historico-pix/limite-diario-pix';
import { EstornoPixDto } from './dto/estorno-pix.dto';
import { TransferenciaPixDto } from './dto/transferencia-pix.dto';

export interface ContextoTransferenciaPix {
  contaOrigemId: string;
  usuarioId: string;
}

@Injectable()
export class PixTransferenciaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly historicoPixService: HistoricoPixService,
  ) {}

  @medirPix('estorno')
  async estornar(contexto: ContextoTransferenciaPix, dto: EstornoPixDto) {
    return this.prisma.$transaction(async (tx) => {
      const original = await tx.transacaoPix.findUnique({
        where: { transacaoId: dto.transacaoIdOriginal },
      });
      if (!original)
        throw new NotFoundException('Transação original não encontrada');
      if (original.contaDestinoId !== contexto.contaOrigemId)
        throw new ForbiddenException(
          'Apenas a conta recebedora pode devolver o PIX',
        );
      const titular = await tx.usuarioConta.findFirst({
        where: {
          contaId: contexto.contaOrigemId,
          usuarioId: contexto.usuarioId,
          papel: 'TITULAR',
          usuario: { status: 'ATIVO' },
          conta: { status: 'ATIVA' },
        },
      });
      if (!titular)
        throw new ForbiddenException(
          'Conta ou usuário sem permissão para estornar',
        );
      if (original.transacaoEstornoId)
        throw new ConflictException('Transação já estornada');
      if (original.status !== 'EFETIVADA')
        throw new BadRequestException('Transação não está efetivada');
      if (
        original.tipoOperacao === 'ESTORNO' ||
        !original.contaOrigemId ||
        original.contaOrigemId === original.contaDestinoId ||
        original.valor.lessThanOrEqualTo(0)
      )
        throw new BadRequestException('Transação não elegível para devolução');
      const estorno = await tx.transacaoPix.create({
        data: {
          valor: original.valor,
          tipoOperacao: 'ESTORNO',
          status: 'EFETIVADA',
          dataEfetivacao: new Date(),
          contaOrigemId: original.contaDestinoId,
          contaDestinoId: original.contaOrigemId,
          usuarioSolicitanteId: contexto.usuarioId,
          motivoEstorno: dto.motivo?.trim() || null,
        },
      });
      // A atualização condicional bloqueia a linha e apenas uma transação concorrente vence.
      const vinculo = await tx.transacaoPix.updateMany({
        where: {
          transacaoId: original.transacaoId,
          transacaoEstornoId: null,
          status: 'EFETIVADA',
        },
        data: { transacaoEstornoId: estorno.transacaoId },
      });
      if (vinculo.count !== 1)
        throw new ConflictException('Transação já estornada');
      const debito = await tx.conta.updateMany({
        where: {
          contaId: contexto.contaOrigemId,
          status: 'ATIVA',
          saldo: { gte: original.valor },
        },
        data: { saldo: { decrement: original.valor } },
      });
      if (debito.count !== 1)
        throw new BadRequestException('Saldo insuficiente para devolução');
      await tx.conta.update({
        where: { contaId: original.contaOrigemId },
        data: { saldo: { increment: original.valor } },
      });
      await tx.logAtividade.create({
        data: { usuarioId: contexto.usuarioId, acao: 'ESTORNO_PIX' },
      });
      return estorno;
    });
  }

  @medirPix('transferencia')
  async transferir(
    contexto: ContextoTransferenciaPix,
    dto: TransferenciaPixDto,
  ) {
    const { contaOrigemId, usuarioId } = contexto;
    const { chavePixDestino } = dto;
    const valor = new Prisma.Decimal(dto.valor);
    const dataAgendamento =
      dto.dataAgendamento == null ? null : new Date(dto.dataAgendamento);

    if (dataAgendamento) {
      const dataInvalida = Number.isNaN(dataAgendamento.getTime());
      const dataFutura = dataAgendamento.getTime() > Date.now();

      if (dataInvalida || !dataFutura) {
        throw new BadRequestException(
          'A data de agendamento deve ser uma data futura válida',
        );
      }
    }

    const transacao = await this.prisma.$transaction(
      async (tx) => {
        const contaOrigem = await tx.conta.findUnique({
          where: { contaId: contaOrigemId },
          include: {
            usuarios: {
              where: { usuarioId },
              include: { usuario: true },
            },
          },
        });

        if (!contaOrigem) {
          throw new NotFoundException('Conta de origem não encontrada');
        }

        const vinculo = contaOrigem.usuarios[0];

        if (!vinculo || !['TITULAR', 'OPERADOR'].includes(vinculo.papel)) {
          throw new ForbiddenException(
            'O usuário não possui permissão para transferir desta conta',
          );
        }

        if (
          contaOrigem.status !== 'ATIVA' ||
          vinculo.usuario.status !== 'ATIVO'
        ) {
          throw new ForbiddenException(
            'A conta de origem e o usuário precisam estar ativos',
          );
        }

        if (dataAgendamento && valor.greaterThan(contaOrigem.limiteDiarioPix)) {
          throw new BadRequestException(
            'O valor ultrapassa o limite diário PIX da conta',
          );
        }

        const chaveDestino = await tx.chavePix.findUnique({
          where: { valorChave: chavePixDestino },
          include: {
            conta: {
              include: {
                usuarios: true,
              },
            },
          },
        });

        if (chaveDestino?.status === 'SUSPENSA') {
          throw new BadRequestException('A chave PIX de destino está suspensa');
        }

        if (
          !chaveDestino ||
          chaveDestino.status !== 'ATIVA' ||
          chaveDestino.conta.status !== 'ATIVA'
        ) {
          throw new NotFoundException('Chave PIX de destino inválida');
        }

        if (chaveDestino.contaId === contaOrigemId) {
          throw new BadRequestException(
            'Não é possível transferir para você mesmo ou para a sua própria conta',
          );
        }

        let instanteEfetivacao: Date | undefined;
        if (!dataAgendamento) {
          // A mesma ordem de bloqueio é usada pelo executor dos agendamentos.
          await tx.$queryRaw`
          SELECT "contaId" FROM "Conta"
          WHERE "contaId" IN (${contaOrigemId}, ${chaveDestino.contaId})
          ORDER BY "contaId" FOR UPDATE
        `;
          const origemBloqueada = await tx.conta.findUniqueOrThrow({
            where: { contaId: contaOrigemId },
          });
          if (origemBloqueada.status !== 'ATIVA') {
            throw new ForbiddenException(
              'A conta de origem precisa estar ativa',
            );
          }
          instanteEfetivacao = new Date();
          if (
            await limiteDiarioExcedido(
              tx,
              contaOrigemId,
              valor,
              origemBloqueada.limiteDiarioPix,
              instanteEfetivacao,
            )
          ) {
            throw new BadRequestException(
              'O valor ultrapassa o limite diário PIX da conta',
            );
          }
          const contaOrigemAtualizada = await tx.conta.update({
            where: { contaId: contaOrigemId },
            data: {
              saldo: { decrement: valor },
            },
          });

          if (contaOrigemAtualizada.saldo.lessThan(0)) {
            throw new BadRequestException('Saldo insuficiente');
          }

          await tx.conta.update({
            where: { contaId: chaveDestino.contaId },
            data: {
              saldo: { increment: valor },
            },
          });
        }

        const transacao = await this.historicoPixService.registrarTransacao(
          {
            chavePixUtilizada: chavePixDestino,
            valor,
            tipoOperacao: TipoOperacao.TRANSFERENCIA_SAIDA,
            status: dataAgendamento
              ? StatusTransacao.PENDENTE
              : StatusTransacao.EFETIVADA,
            ...(dataAgendamento ? { dataAgendamento } : {}),
            contaOrigemId,
            contaDestinoId: chaveDestino.contaId,
            usuarioSolicitanteId: usuarioId,
            latitude: dto.latitude,
            longitude: dto.longitude,
          },
          tx,
          instanteEfetivacao,
        );

        await tx.logAtividade.create({
          data: {
            acao: 'TRANSFERENCIA PIX',
            usuarioId,
          },
        });

        return transacao;
      },
      { maxWait: 10000, timeout: 20000 },
    );

    if (!dataAgendamento) {
      this.eventEmitter.emit('pix.efetivado', transacao);
    }

    return transacao;
  }
}
