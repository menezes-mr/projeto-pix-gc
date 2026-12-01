// BR Code estático: Manual de Padrões para Iniciação do Pix, Banco Central.
function campo(id: string, valor: string): string {
  if (valor.length > 99) throw new Error("Campo PIX muito longo");
  return id + String(valor.length).padStart(2, "0") + valor;
}

function texto(valor: string, tamanho: number): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .trim()
    .slice(0, tamanho);
}

export function gerarPayloadPix(
  chave: string,
  nome: string,
  cidade: string,
  valor?: string,
): string {
  if (!/^[\x20-\x7e]+$/.test(chave))
    throw new Error("Chave incompatível com o código PIX");
  const recebedor = texto(nome, 25);
  const municipio = texto(cidade, 15);
  if (!recebedor || !municipio)
    throw new Error("Informe o nome e a cidade do recebedor");
  const dados =
    campo("00", "01") +
    campo("26", campo("00", "br.gov.bcb.pix") + campo("01", chave)) +
    campo("52", "0000") +
    campo("53", "986") +
    (valor ? campo("54", valor) : "") +
    campo("58", "BR") +
    campo("59", recebedor) +
    campo("60", municipio) +
    campo("62", campo("05", "***")) +
    "6304";
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(dados)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return dados + crc.toString(16).toUpperCase().padStart(4, "0");
}

export interface PayloadPixLido {
  chave: string;
  valor: number | null;
  nome: string | null;
}

function calcularCrc(dados: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(dados)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function lerCampos(texto: string): Map<string, string> {
  const campos = new Map<string, string>();
  let posicao = 0;
  while (posicao < texto.length) {
    const id = texto.slice(posicao, posicao + 2);
    const tamanhoTexto = texto.slice(posicao + 2, posicao + 4);
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(tamanhoTexto))
      throw new Error("Código Pix inválido");
    const fim = posicao + 4 + Number(tamanhoTexto);
    if (fim > texto.length) throw new Error("Código Pix inválido");
    campos.set(id, texto.slice(posicao + 4, fim));
    posicao = fim;
  }
  return campos;
}

export function lerPayloadPix(codigo: string): PayloadPixLido {
  const texto = codigo.replace(/[\r\n]+/g, "").trim();
  if (
    texto.length < 30 ||
    !texto.startsWith("000201") ||
    texto.slice(-8, -4) !== "6304"
  )
    throw new Error("Código Pix Copia e Cola inválido");
  if (calcularCrc(texto.slice(0, -4)) !== texto.slice(-4).toUpperCase())
    throw new Error(
      "Código Pix inválido: confira se ele foi copiado por completo",
    );
  const campos = lerCampos(texto);
  const conta = campos.get("26");
  if (!conta) throw new Error("Código Pix sem chave de recebimento");
  const dadosConta = lerCampos(conta);
  if (dadosConta.has("25"))
    throw new Error("Pix com cobrança dinâmica não é suportado");
  const chave = dadosConta.get("01");
  if (dadosConta.get("00")?.toLowerCase() !== "br.gov.bcb.pix" || !chave)
    throw new Error("Código Pix sem chave de recebimento");
  const valorTexto = campos.get("54");
  let valor: number | null = null;
  if (valorTexto) {
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(valorTexto) || Number(valorTexto) <= 0)
      throw new Error("Valor do código Pix inválido");
    valor = Number(valorTexto);
  }
  return { chave, valor, nome: campos.get("59") ?? null };
}
