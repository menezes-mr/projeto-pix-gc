import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import vm from "node:vm";

const source = fs.readFileSync("src/lib/relatorio-csv.ts", "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

const context = { exports: {} };
vm.runInNewContext(js, context);

const {
  gerarConteudoRelatorioCsv,
  gerarNomeArquivoRelatorioCsv,
  escapeCsvCell,
} = context.exports;

test("gera CSV amigavel ao usuario sem expor IDs internos", () => {
  const csv = gerarConteudoRelatorioCsv(
    {
      titular: "Maria Silva",
      conta: { agencia: "0001", numeroConta: "123456-7" },
      resumo: {
        totalRecebido: 500,
        totalEnviado: 150.5,
        balancoPeriodo: 349.5,
        quantidadeTransacoes: 2,
      },
      transacoes: [
        {
          valor: 150.5,
          tipoOperacao: "TRANSFERENCIA",
          direcao: "SAIDA",
          status: "EFETIVADA",
          chavePixUtilizada: "joao@email.com",
          dataEfetivacao: "2026-11-10T14:30:00.000Z",
          contaOrigem: { agencia: "0001", numeroConta: "123456-7" },
          contaDestino: { agencia: "0001", numeroConta: "999999-0" },
          usuarioSolicitante: { nomeCompleto: "Maria Silva" },
        },
      ],
    },
    { dataInicio: "2026-11-01", dataFim: "2026-11-30" },
  );

  assert.ok(!csv.includes("Usuario ID"));
  assert.ok(!csv.includes("ID Transacao"));
  assert.ok(!csv.includes("transacaoId"));
  assert.match(csv, /"Titular";"Maria Silva"/);
  assert.match(csv, /"Conta";"Ag 0001 \/ C\/C 123456-7"/);
  assert.match(csv, /"Período";"01\/11\/2026 até 30\/11\/2026"/);
  assert.match(csv, /"Saída";"Transferência PIX";"Efetivada";"150,50"/);
});

test("protege contra injecao de formula em celulas CSV", () => {
  assert.equal(escapeCsvCell("=CMD()"), `"'=CMD()"`);
  assert.equal(escapeCsvCell("-150,00"), `"-150,00"`);
});

test("gera nome de arquivo identificando conta e periodo", () => {
  const nome = gerarNomeArquivoRelatorioCsv(
    {
      conta: { agencia: "0001", numeroConta: "123456-7" },
      resumo: {
        totalEnviado: 0,
        totalRecebido: 0,
        balancoPeriodo: 0,
        quantidadeTransacoes: 0,
      },
    },
    { dataInicio: "2026-11-01", dataFim: "2026-11-30" },
  );

  assert.equal(
    nome,
    "relatorio_transferencias_conta_123456-7_2026-11-01_a_2026-11-30.csv",
  );
});
