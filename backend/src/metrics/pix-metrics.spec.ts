import { BadRequestException } from '@nestjs/common';
import { medirPix, pixRegistry } from './pix-metrics';

describe('métricas PIX', () => {
  it('conta resultados após a operação e categoriza rejeições', async () => {
    class Operacao {
      @medirPix('estorno')
      async executar(falhar: boolean) {
        await Promise.resolve();
        if (falhar) throw new BadRequestException('rejeitado');
        return { status: 'EFETIVADA' };
      }
    }
    const operacao = new Operacao();
    await operacao.executar(false);
    await expect(operacao.executar(true)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const metricas = await pixRegistry.metrics();
    expect(metricas).toContain(
      'pix_operacoes_total{tipo="estorno",resultado="efetivada",motivo="nenhum"} 1',
    );
    expect(metricas).toContain(
      'pix_operacoes_total{tipo="estorno",resultado="falha",motivo="rejeitada"} 1',
    );
    expect(metricas).toContain(
      'pix_operacao_duracao_seconds_count{tipo="estorno"} 2',
    );
  });
});
