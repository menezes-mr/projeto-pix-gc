"use client";

import React, { useState, useEffect } from "react";
import { Lock, User, Loader2, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import axios from "axios";
import { api } from "@/lib/api";
import { lerPayloadPix, type PayloadPixLido } from "@/lib/pix-payload";

interface Recipient {
  chavePix: string;
  tipoChave: string;
  nomeCompleto: string;
  documentoMascarado: string;
  contaId?: string;
}

interface ContatoPix {
  contatoId: string;
  nomeContato: string;
  chavePix: string;
  tipoChave: string;
}

interface StepKeyProps {
  onNext: (recipient: Recipient, valorFixo?: number) => void;
}

export function StepKey({ onNext }: StepKeyProps) {
  const { user } = useAuth();
  const isTitular = (user?.role || "TITULAR") === "TITULAR";
  const [mode, setMode] = useState<"chave" | "codigo">("chave");
  const [pixKey, setPixKey] = useState(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("chave") || "";
    }
    return "";
  });
  const [pixCode, setPixCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [contacts, setContacts] = useState<ContatoPix[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(isTitular);

  useEffect(() => {
    if (!isTitular) return;
    let active = true;

    const fetchContacts = async () => {
      try {
        const response = await api.get<ContatoPix[]>("/contatos");
        if (active) {
          setContacts(Array.isArray(response.data) ? response.data : []);
        }
      } catch (err: unknown) {
        console.error("Erro ao carregar contatos PIX:", err);
      } finally {
        if (active) {
          setLoadingContacts(false);
        }
      }
    };

    fetchContacts();

    return () => {
      active = false;
    };
  }, [isTitular]);

  const changeMode = (next: "chave" | "codigo") => {
    setMode(next);
    setError("");
  };

  const submitKey = async (keyToSubmit: string, valorFixo?: number) => {
    const trimmed = keyToSubmit.trim();
    if (trimmed.length <= 3) return;

    if (
      (user?.document &&
        trimmed.replace(/\D/g, "") === user.document.replace(/\D/g, "")) ||
      (user?.email && trimmed.toLowerCase() === user.email.toLowerCase())
    ) {
      setError(
        "Você não pode transferir para si mesmo (sua própria chave PIX).",
      );
      return;
    }

    setLoading(true);
    setError("");

    try {
      const lookupKey = /^[\d.\-/\s]+$/.test(trimmed)
        ? trimmed.replace(/\D/g, "")
        : trimmed;
      const response = await api.get(
        `/pix/chaves/${encodeURIComponent(lookupKey)}`,
      );
      const data = response.data as Recipient;

      if (data.contaId && user?.contaId && data.contaId === user.contaId) {
        setError("Você não pode transferir para a sua própria conta bancária.");
        return;
      }

      onNext(data, valorFixo);
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || "Chave PIX não encontrada.");
      } else {
        setError("Chave PIX não encontrada.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === "codigo") {
      let lido: PayloadPixLido;
      try {
        lido = lerPayloadPix(pixCode);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Código Pix inválido.");
        return;
      }
      await submitKey(lido.chave, lido.valor ?? undefined);
      return;
    }

    await submitKey(pixKey);
  };

  const handleSelectContact = async (contact: ContatoPix) => {
    if (loading) return;
    setPixKey(contact.chavePix);
    await submitKey(contact.chavePix);
  };

  const currentInput = mode === "chave" ? pixKey : pixCode;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-2">
        <h3 className="text-xl font-bold text-gray-900 text-center">
          Para quem você quer transferir?
        </h3>
        <p className="text-sm text-gray-500 text-center mb-4">
          {mode === "chave"
            ? "Digite o CPF, CNPJ, e-mail, telefone ou chave aleatória do destinatário."
            : "Cole o código Pix Copia e Cola que você recebeu."}
        </p>
      </div>

      <div className="grid grid-cols-2 rounded-lg border border-gray-200 bg-white p-1">
        <button
          type="button"
          onClick={() => changeMode("chave")}
          aria-pressed={mode === "chave"}
          className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${mode === "chave" ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-50"}`}
        >
          Chave Pix
        </button>
        <button
          type="button"
          onClick={() => changeMode("codigo")}
          aria-pressed={mode === "codigo"}
          className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${mode === "codigo" ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-50"}`}
        >
          Pix Copia e Cola
        </button>
      </div>

      {mode === "chave" ? (
        <Input
          placeholder="Chave PIX..."
          value={pixKey}
          onChange={(e) => {
            setPixKey(e.target.value);
            setError("");
          }}
          autoFocus
          className={`text-lg py-6 ${error ? "border-red-500" : ""}`}
        />
      ) : (
        <textarea
          placeholder="Cole aqui o código Pix Copia e Cola..."
          value={pixCode}
          onChange={(e) => {
            setPixCode(e.target.value);
            setError("");
          }}
          autoFocus
          className={`w-full min-h-[120px] rounded-md border bg-white px-3 py-3 text-sm font-mono outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 ${error ? "border-red-500" : "border-gray-300"}`}
        />
      )}
      {error && (
        <span className="text-red-500 text-sm font-medium -mt-4">{error}</span>
      )}

      {mode === "chave" && isTitular && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-700">
            <Users className="w-4 h-4" />
            <span>Contatos Rápidos</span>
          </div>

          {loadingContacts ? (
            <div className="flex items-center justify-center py-4 text-gray-600 gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Carregando contatos...</span>
            </div>
          ) : contacts.length === 0 ? (
            <p className="text-xs text-gray-600 py-2">
              Nenhum contato salvo encontrado.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {contacts.map((contact) => (
                <button
                  key={contact.contatoId}
                  type="button"
                  disabled={loading}
                  onClick={() => handleSelectContact(contact)}
                  className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 bg-gray-50/70 hover:bg-indigo-50/60 hover:border-indigo-200 transition-colors text-left disabled:opacity-50"
                >
                  <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-sm shrink-0">
                    {contact.nomeContato.trim().charAt(0).toUpperCase() || (
                      <User className="w-4 h-4" />
                    )}
                  </div>
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="text-sm font-semibold text-gray-900 truncate">
                      {contact.nomeContato}
                    </span>
                    <span className="text-xs text-gray-600 truncate">
                      {contact.tipoChave}: {contact.chavePix}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <Button
        type="submit"
        disabled={currentInput.trim().length <= 3 || loading}
        className="w-full bg-indigo-600 hover:bg-indigo-700 text-white h-12 text-lg gap-2 mt-4"
      >
        <Lock className="w-5 h-5" />
        {loading ? "Buscando..." : "Continuar"}
      </Button>
    </form>
  );
}
