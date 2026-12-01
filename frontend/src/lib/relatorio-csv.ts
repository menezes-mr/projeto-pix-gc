export interface RelatorioContaResumo {
  agencia: string;
  numeroConta: string;
}

export interface RelatorioTransacaoItem {
  valor: number;
  tipoOperacao: string;
  direcao?: string;
  status: string;
  chavePixUtilizada?: string | null;
  dataEfetivacao?: string | null;
  dataAgendamento?: string | null;
  contaOrigem?: RelatorioContaResumo | null;
  contaDestino?: RelatorioContaResumo | null;
  usuarioSolicitante?: { nomeCompleto?: string | null } | null;
}

export interface RelatorioUsuarioResponse {
  titular?: string;
  conta?: RelatorioContaResumo | null;
  periodo?: {
    dataInicio: string | null;
    dataFim: string | null;
  };
  resumo: {
    totalEnviado: number;
    totalRecebido: number;
    totalEntradas?: number;
    totalSaidas?: number;
    balancoPeriodo: number;
    quantidadeTransacoes: number;
  };
  transacoes?: RelatorioTransacaoItem[];
}

export interface GerarCsvOptions {
  dataInicio?: string;
  dataFim?: string;
  titularFallback?: string;
  geradoEm?: Date;
}

const DIRECAO_LABELS: Record<string, string> = {
  ENTRADA: "Entrada",
  SAIDA: "Saída",
};

const TIPO_OPERACAO_LABELS: Record<string, string> = {
  TRANSFERENCIA: "Transferência PIX",
  RECEBIMENTO: "Recebimento PIX",
  ESTORNO: "Estorno PIX",
  AGENDAMENTO: "Agendamento PIX",
};

const STATUS_LABELS: Record<string, string> = {
  EFETIVADA: "Efetivada",
  CONCLUIDA: "Efetivada",
  PENDENTE: "Pendente",
  CANCELADA: "Cancelada",
  FALHA: "Não efetivada",
};

export function escapeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  const ehNumeroNegativo = /^-\d+([.,]\d+)?$/.test(text.trim());
  if (!ehNumeroNegativo && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function formatarValorCsv(valor: number): string {
  const num = Number(valor);
  if (!Number.isFinite(num)) return "0,00";
  return num.toFixed(2).replace(".", ",");
}

export function formatarDataPeriodoCsv(data?: string | null): string {
  if (!data) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(data.trim());
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = new Date(data);
  if (Number.isNaN(parsed.getTime())) return data;
  return parsed.toLocaleDateString("pt-BR");
}

function formatarDataHoraCsv(data?: string | null): string {
  if (!data) return "—";
  const parsed = new Date(data);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatarContaCsv(conta?: RelatorioContaResumo | null): string {
  if (!conta?.agencia && !conta?.numeroConta) return "Externa / Não informada";
  if (conta.agencia && conta.numeroConta) {
    return `Ag ${conta.agencia} / C/C ${conta.numeroConta}`;
  }
  return conta.numeroConta || conta.agencia || "—";
}

export function gerarConteudoRelatorioCsv(
  dados: RelatorioUsuarioResponse,
  options: GerarCsvOptions = {},
): string {
  const inicio = options.dataInicio ?? dados.periodo?.dataInicio ?? "";
  const fim = options.dataFim ?? dados.periodo?.dataFim ?? "";

  const textoPeriodo =
    inicio || fim
      ? `${formatarDataPeriodoCsv(inicio) || "Início"} até ${formatarDataPeriodoCsv(fim) || "Atual"}`
      : "Todo o período";

  const textoConta = dados.conta
    ? formatarContaCsv(dados.conta)
    : "Todas as contas vinculadas";

  const geradoEm = (options.geradoEm ?? new Date()).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const linhas: string[][] = [
    ["RELATÓRIO DE TRANSFERÊNCIAS E MOVIMENTAÇÕES PIX"],
    ["Titular", dados.titular || options.titularFallback || "Usuário"],
    ["Conta", textoConta],
    ["Período", textoPeriodo],
    ["Gerado em", geradoEm],
    ["Total de Entradas (R$)", formatarValorCsv(dados.resumo.totalRecebido)],
    ["Total de Saídas (R$)", formatarValorCsv(dados.resumo.totalEnviado)],
    ["Balanço do Período (R$)", formatarValorCsv(dados.resumo.balancoPeriodo)],
    [
      "Movimentações Efetivadas",
      String(dados.resumo.quantidadeTransacoes ?? 0),
    ],
    [],
    [
      "Data/Hora",
      "Movimentação",
      "Tipo",
      "Status",
      "Valor (R$)",
      "Chave PIX",
      "Conta Origem",
      "Conta Destino",
      "Realizada por",
    ],
  ];

  for (const tx of dados.transacoes ?? []) {
    const dataRef = tx.dataEfetivacao || tx.dataAgendamento;
    const direcaoCodigo = tx.direcao?.toUpperCase() ?? "";
    const tipoCodigo = tx.tipoOperacao?.toUpperCase() ?? "";
    const statusCodigo = tx.status?.toUpperCase() ?? "";

    linhas.push([
      formatarDataHoraCsv(dataRef),
      DIRECAO_LABELS[direcaoCodigo] || tx.direcao || "—",
      TIPO_OPERACAO_LABELS[tipoCodigo] || tx.tipoOperacao || "—",
      STATUS_LABELS[statusCodigo] || tx.status || "—",
      formatarValorCsv(tx.valor),
      tx.chavePixUtilizada?.trim() || "Não informada",
      formatarContaCsv(tx.contaOrigem),
      formatarContaCsv(tx.contaDestino),
      tx.usuarioSolicitante?.nomeCompleto?.trim() || "—",
    ]);
  }

  return (
    "\uFEFF" +
    linhas.map((linha) => linha.map(escapeCsvCell).join(";")).join("\r\n")
  );
}

export function gerarNomeArquivoRelatorioCsv(
  dados: RelatorioUsuarioResponse,
  options: Pick<GerarCsvOptions, "dataInicio" | "dataFim"> = {},
): string {
  const sufixoConta = dados.conta?.numeroConta
    ? `_conta_${dados.conta.numeroConta.replace(/[^a-zA-Z0-9_-]/g, "")}`
    : "";
  const inicio = options.dataInicio ?? dados.periodo?.dataInicio ?? "";
  const fim = options.dataFim ?? dados.periodo?.dataFim ?? "";
  const sufixoPeriodo =
    inicio || fim ? `_${inicio || "inicio"}_a_${fim || "atual"}` : "";

  return `relatorio_transferencias${sufixoConta}${sufixoPeriodo}.csv`;
}

export function baixarRelatorioCsv(
  dados: RelatorioUsuarioResponse,
  options: GerarCsvOptions = {},
): void {
  const conteudoCsv = gerarConteudoRelatorioCsv(dados, options);
  const nomeArquivo = gerarNomeArquivoRelatorioCsv(dados, options);

  const blob = new Blob([conteudoCsv], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", nomeArquivo);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
