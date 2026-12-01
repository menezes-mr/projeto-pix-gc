"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Users,
  UserPlus,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  Download,
  FileSpreadsheet,
  ArrowLeftRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/auth-context";
import { api } from "@/lib/api";
import {
  baixarRelatorioCsv,
  type RelatorioUsuarioResponse,
} from "@/lib/relatorio-csv";
import { isAxiosError } from "axios";

export interface CotitularItem {
  usuarioId: string;
  contaId: string;
  papel: "TITULAR" | "OPERADOR" | "DEPENDENTE" | string;
  usuario: {
    usuarioId: string;
    nomeCompleto: string;
    email: string;
    cpfCnpj: string;
    telefone?: string | null;
    status: string;
  };
}

const ROLE_STYLES: Record<string, string> = {
  TITULAR: "bg-indigo-50 text-indigo-700 border-indigo-200",
  OPERADOR: "bg-emerald-50 text-emerald-700 border-emerald-200",
  DEPENDENTE: "bg-amber-50 text-amber-700 border-amber-200",
};

function formatDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function CoHoldersCard() {
  const { user, refreshAccount, switchAccount } = useAuth();
  const contaId = user?.contaId;
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(
    null,
  );

  const [cotitulares, setCotitulares] = useState<CotitularItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [identificador, setIdentificador] = useState("");
  const [papel, setPapel] = useState<"TITULAR" | "OPERADOR" | "DEPENDENTE">(
    "OPERADOR",
  );
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [escopoConta, setEscopoConta] = useState<"ATIVA" | "TODAS">("ATIVA");
  const [filtroDirecao, setFiltroDirecao] = useState<"" | "ENTRADA" | "SAIDA">(
    "",
  );
  const [filtroStatus, setFiltroStatus] = useState<
    "" | "EFETIVADA" | "PENDENTE"
  >("");
  const [exportingCsv, setExportingCsv] = useState(false);

  const carregarCotitulares = useCallback(async () => {
    if (!contaId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await api.get<CotitularItem[]>(
        `/contas/${contaId}/titulares`,
      );
      setCotitulares(response.data);
    } catch (err: unknown) {
      if (isAxiosError<{ message?: string | string[] }>(err)) {
        const msg = err.response?.data?.message;
        setError(
          Array.isArray(msg)
            ? msg.join(", ")
            : msg || "Não foi possível carregar os cotitulares da conta.",
        );
      } else {
        setError("Não foi possível carregar os cotitulares da conta.");
      }
    } finally {
      setLoading(false);
    }
  }, [contaId]);

  useEffect(() => {
    if (!contaId) return;

    let active = true;
    api
      .get<CotitularItem[]>(`/contas/${contaId}/titulares`)
      .then((response) => {
        if (active) {
          setCotitulares(response.data);
          setError("");
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isAxiosError<{ message?: string | string[] }>(err)) {
          const msg = err.response?.data?.message;
          setError(
            Array.isArray(msg)
              ? msg.join(", ")
              : msg || "Não foi possível carregar os cotitulares da conta.",
          );
        } else {
          setError("Não foi possível carregar os cotitulares da conta.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [contaId]);

  const titularesAtivosCount = cotitulares.filter(
    (item) => item.papel === "TITULAR" && item.usuario?.status === "ATIVO",
  ).length;

  const usuarioLogadoEhTitular =
    user?.role === "TITULAR" ||
    cotitulares.some(
      (item) => item.usuarioId === user?.id && item.papel === "TITULAR",
    );

  const handleTrocarConta = async (targetContaId: string) => {
    if (!targetContaId || targetContaId === contaId) return;
    setSwitchingAccountId(targetContaId);
    try {
      await switchAccount(targetContaId);
    } finally {
      setSwitchingAccountId(null);
    }
  };

  const handleAdicionarCotitular = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contaId || !identificador.trim()) return;

    setSubmitting(true);
    setFeedback(null);

    try {
      await api.post(`/contas/${contaId}/titulares`, {
        identificador: identificador.trim(),
        papel,
      });
      setIdentificador("");
      setPapel("OPERADOR");
      setModalOpen(false);
      setFeedback({
        type: "success",
        text: "Cotitular adicionado à conta com sucesso.",
      });
      await carregarCotitulares();
      await refreshAccount();
    } catch (err: unknown) {
      if (isAxiosError<{ message?: string | string[] }>(err)) {
        const msg = err.response?.data?.message;
        setFeedback({
          type: "error",
          text: Array.isArray(msg)
            ? msg.join(", ")
            : msg || "Erro ao adicionar cotitular.",
        });
      } else {
        setFeedback({
          type: "error",
          text: "Erro ao adicionar cotitular.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoverCotitular = async (usuarioIdRemover: string) => {
    if (!contaId) return;
    setRemovingId(usuarioIdRemover);
    setFeedback(null);

    try {
      await api.delete(`/contas/${contaId}/titulares/${usuarioIdRemover}`);
      setFeedback({
        type: "success",
        text: "Cotitular desvinculado da conta com sucesso.",
      });
      await carregarCotitulares();
      await refreshAccount();
    } catch (err: unknown) {
      if (isAxiosError<{ message?: string | string[] }>(err)) {
        const msg = err.response?.data?.message;
        setFeedback({
          type: "error",
          text: Array.isArray(msg)
            ? msg.join(", ")
            : msg || "Não foi possível remover o cotitular.",
        });
      } else {
        setFeedback({
          type: "error",
          text: "Não foi possível remover o cotitular.",
        });
      }
    } finally {
      setRemovingId(null);
    }
  };

  const aplicarPeriodoRapido = (tipo: "7d" | "30d" | "mes" | "tudo") => {
    setFeedback(null);
    if (tipo === "tudo") {
      setDataInicio("");
      setDataFim("");
      return;
    }
    const hoje = new Date();
    const inicio = new Date(hoje);
    if (tipo === "7d") {
      inicio.setDate(hoje.getDate() - 7);
    } else if (tipo === "30d") {
      inicio.setDate(hoje.getDate() - 30);
    } else {
      inicio.setDate(1);
    }
    setDataInicio(formatDateInput(inicio));
    setDataFim(formatDateInput(hoje));
  };

  const limparFiltrosRelatorio = () => {
    setDataInicio("");
    setDataFim("");
    setEscopoConta("ATIVA");
    setFiltroDirecao("");
    setFiltroStatus("");
    setFeedback(null);
  };

  const handleExportarRelatorioCsv = async () => {
    if (!user?.id) return;
    if (dataInicio && dataFim && dataFim < dataInicio) {
      setFeedback({
        type: "error",
        text: "A data final não pode ser anterior à data inicial.",
      });
      return;
    }

    setExportingCsv(true);
    setFeedback(null);

    try {
      const response = await api.get<RelatorioUsuarioResponse>(
        `/usuarios/${user.id}/relatorios/transacoes`,
        {
          params: {
            ...(escopoConta === "ATIVA" && contaId ? { contaId } : {}),
            ...(dataInicio ? { dataInicio } : {}),
            ...(dataFim ? { dataFim } : {}),
            ...(filtroDirecao ? { direcao: filtroDirecao } : {}),
            ...(filtroStatus ? { status: filtroStatus } : {}),
          },
        },
      );

      baixarRelatorioCsv(response.data, {
        dataInicio,
        dataFim,
        titularFallback: user.name,
      });

      setFeedback({
        type: "success",
        text: "Planilha de transferências exportada com sucesso!",
      });
    } catch (err: unknown) {
      if (isAxiosError<{ message?: string | string[] }>(err)) {
        const msg = err.response?.data?.message;
        setFeedback({
          type: "error",
          text: Array.isArray(msg)
            ? msg.join(", ")
            : msg || "Não foi possível exportar o relatório em CSV.",
        });
      } else {
        setFeedback({
          type: "error",
          text: "Não foi possível exportar o relatório em CSV.",
        });
      }
    } finally {
      setExportingCsv(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-indigo-600">
          <Users className="w-5 h-5" />
          <h3 className="font-semibold text-gray-900">Cotitulares da Conta</h3>
        </div>

        {usuarioLogadoEhTitular && contaId && (
          <Button
            type="button"
            onClick={() => {
              setFeedback(null);
              setModalOpen(true);
            }}
            className="bg-indigo-600 hover:bg-indigo-700 gap-2 h-9 px-3 text-xs"
          >
            <UserPlus className="w-4 h-4" />
            Adicionar Cotitular
          </Button>
        )}
      </div>

      <p className="text-sm text-gray-600">
        Gerencie os membros vinculados à conta ativa (
        <strong className="text-gray-900">C/C {user?.accountNumber || "---"}</strong>) e alterne entre as
        contas que você participa.
      </p>

      {user?.accounts && user.accounts.length > 1 && (
        <div className="flex flex-col gap-2 bg-gray-50/80 border border-gray-100 rounded-lg p-3.5">
          <span className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
            <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-600" />
            Contas que Participo ({user.accounts.length})
          </span>
          <div className="flex flex-col gap-2">
            {user.accounts.map((acc) => {
              const isCurrent = acc.contaId === contaId;
              return (
                <div
                  key={acc.contaId}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-xs ${
                    isCurrent
                      ? "bg-indigo-50/70 border-indigo-200"
                      : "bg-white border-gray-200"
                  }`}
                >
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-gray-900">
                        Ag {acc.agencia} • C/C {acc.numeroConta}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          ROLE_STYLES[acc.papel] ||
                          "bg-gray-100 text-gray-700 border-gray-200"
                        }`}
                      >
                        {acc.papel}
                      </span>
                    </div>
                    <span className="text-gray-500 truncate mt-0.5">
                      Titular: {acc.titularNome}
                    </span>
                  </div>
                  {isCurrent ? (
                    <span className="text-[11px] font-bold text-indigo-700 px-2.5 py-1 rounded bg-indigo-100/80">
                      Conta Ativa
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleTrocarConta(acc.contaId)}
                      disabled={switchingAccountId === acc.contaId}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {switchingAccountId === acc.contaId
                        ? "Trocando..."
                        : "Acessar Conta"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-lg flex items-center justify-between gap-2 text-sm ${
            feedback.type === "success"
              ? "bg-emerald-50 text-emerald-700"
              : "bg-red-50 text-red-600"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 text-red-600 p-3 rounded-lg flex items-center gap-2 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-6 text-indigo-600">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : cotitulares.length === 0 ? (
        <div className="text-sm text-gray-600 text-center py-4">
          Nenhum membro vinculado encontrado.
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
          {cotitulares.map((membro) => {
            const ehUnicoTitularAtivo =
              membro.papel === "TITULAR" && titularesAtivosCount <= 1;

            return (
              <li
                key={membro.usuarioId}
                className="p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-gray-900 truncate">
                      {membro.usuario?.nomeCompleto || "Usuário"}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                        ROLE_STYLES[membro.papel] ||
                        "bg-gray-100 text-gray-700 border-gray-200"
                      }`}
                    >
                      {membro.papel}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 truncate mt-0.5">
                    {membro.usuario?.email} · CPF/CNPJ:{" "}
                    {membro.usuario?.cpfCnpj}
                  </p>
                </div>

                {usuarioLogadoEhTitular && (
                  <button
                    type="button"
                    onClick={() => void handleRemoverCotitular(membro.usuarioId)}
                    disabled={
                      ehUnicoTitularAtivo || removingId === membro.usuarioId
                    }
                    title={
                      ehUnicoTitularAtivo
                        ? "Não é possível remover o único titular ativo da conta"
                        : "Remover cotitular"
                    }
                    className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {removingId === membro.usuarioId ? (
                      <Loader2 className="w-4 h-4 animate-spin text-red-600" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleExportarRelatorioCsv();
        }}
        className="border-t border-gray-100 pt-5 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-indigo-600">
              <FileSpreadsheet className="w-4 h-4" />
              <h4 className="text-sm font-semibold text-gray-900">
                Relatório de Transferências da Conta
              </h4>
            </div>
            <p className="text-xs text-gray-500">
              Baixe suas movimentações em planilha (CSV) com resumo do período,
              sem expor identificadores internos de segurança.
            </p>
          </div>
          {user?.accountNumber && (
            <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
              C/C {user.accountNumber}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => aplicarPeriodoRapido("7d")}
            className="px-2.5 py-1 rounded-md border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-medium text-gray-700 transition-colors"
          >
            Últimos 7 dias
          </button>
          <button
            type="button"
            onClick={() => aplicarPeriodoRapido("30d")}
            className="px-2.5 py-1 rounded-md border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-medium text-gray-700 transition-colors"
          >
            Últimos 30 dias
          </button>
          <button
            type="button"
            onClick={() => aplicarPeriodoRapido("mes")}
            className="px-2.5 py-1 rounded-md border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-medium text-gray-700 transition-colors"
          >
            Este mês
          </button>
          <button
            type="button"
            onClick={() => aplicarPeriodoRapido("tudo")}
            className="px-2.5 py-1 rounded-md border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-medium text-gray-700 transition-colors"
          >
            Todo o período
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-gray-700">
            Data inicial
            <input
              type="date"
              value={dataInicio}
              max={dataFim || undefined}
              onChange={(e) => setDataInicio(e.target.value)}
              className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-gray-700">
            Data final
            <input
              type="date"
              value={dataFim}
              min={dataInicio || undefined}
              onChange={(e) => setDataFim(e.target.value)}
              className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-gray-700">
            Movimentações
            <select
              value={filtroDirecao}
              onChange={(e) =>
                setFiltroDirecao(e.target.value as "" | "ENTRADA" | "SAIDA")
              }
              className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900"
            >
              <option value="">Todas (entradas e saídas)</option>
              <option value="ENTRADA">Somente entradas</option>
              <option value="SAIDA">Somente saídas</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-gray-700">
            Situação
            <select
              value={filtroStatus}
              onChange={(e) =>
                setFiltroStatus(
                  e.target.value as "" | "EFETIVADA" | "PENDENTE",
                )
              }
              className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900"
            >
              <option value="">Todas as situações</option>
              <option value="EFETIVADA">Somente efetivadas</option>
              <option value="PENDENTE">Somente pendentes/agendadas</option>
            </select>
          </label>
        </div>

        {user?.accounts && user.accounts.length > 1 && (
          <label className="flex flex-col gap-1 text-xs font-semibold text-gray-700">
            Conta do relatório
            <select
              value={escopoConta}
              onChange={(e) =>
                setEscopoConta(e.target.value as "ATIVA" | "TODAS")
              }
              className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900"
            >
              <option value="ATIVA">
                Somente conta ativa (C/C {user.accountNumber || "---"})
              </option>
              <option value="TODAS">
                Todas as contas que participo ({user.accounts.length})
              </option>
            </select>
          </label>
        )}

        <div className="flex items-center gap-2">
          <Button
            type="submit"
            disabled={exportingCsv || !user?.id}
            className="flex-1 bg-gray-900 hover:bg-black text-white gap-2 h-10 text-xs"
          >
            {exportingCsv ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            Baixar Planilha (CSV)
          </Button>
          {(dataInicio ||
            dataFim ||
            filtroDirecao ||
            filtroStatus ||
            escopoConta !== "ATIVA") && (
            <Button
              type="button"
              onClick={limparFiltrosRelatorio}
              className="h-10 px-3 text-xs bg-white border border-gray-300 text-gray-700 hover:bg-gray-50"
            >
              Limpar
            </Button>
          )}
        </div>
      </form>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-cotitular-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-indigo-600">
                <UserPlus className="w-5 h-5" />
                <h4
                  id="modal-cotitular-title"
                  className="font-semibold text-gray-900"
                >
                  Adicionar Cotitular
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleAdicionarCotitular}
              className="flex flex-col gap-4"
            >
              <Input
                label="CPF/CNPJ ou E-mail do Usuário"
                type="text"
                placeholder="Digite o CPF ou e-mail cadastrado"
                value={identificador}
                onChange={(e) => setIdentificador(e.target.value)}
                required
              />

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">
                  Papel na Conta
                </label>
                <select
                  value={papel}
                  onChange={(e) =>
                    setPapel(
                      e.target.value as "TITULAR" | "OPERADOR" | "DEPENDENTE",
                    )
                  }
                  className="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="TITULAR">TITULAR — Acesso total</option>
                  <option value="OPERADOR">
                    OPERADOR — Movimentação e consultas
                  </option>
                  <option value="DEPENDENTE">
                    DEPENDENTE — Acesso supervisionado
                  </option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 mt-2">
                <Button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={submitting}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-700"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={submitting || !identificador.trim()}
                  className="bg-indigo-600 hover:bg-indigo-700 gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {submitting ? "Adicionando..." : "Adicionar cotitular"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
