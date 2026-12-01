"use client";

import React, { useState } from "react";
import {
  User,
  Lock,
  Mail,
  Phone,
  Loader2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { formatPhone } from "@/lib/utils";
import { isAxiosError } from "axios";

export function PersonalDataForm() {
  const { user, updateProfile } = useAuth();
  const [customEmail, setCustomEmail] = useState<string | null>(null);
  const [customPhone, setCustomPhone] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmEmailModal, setConfirmEmailModal] = useState(false);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const savedEmail = user?.email || "";
  const savedPhone = formatPhone(user?.phone || "");
  const email = customEmail ?? savedEmail;
  const phone = customPhone ?? savedPhone;
  const isEmailChanged =
    email.trim().toLowerCase() !== savedEmail.trim().toLowerCase();
  const hasChanges = email !== savedEmail || phone !== savedPhone;

  const handleReset = () => {
    setCustomEmail(null);
    setCustomPhone(null);
    setConfirmEmailModal(false);
    setStatus("idle");
    setMessage("");
  };

  const executeSave = async () => {
    const phoneDigits = phone.replace(/\D/g, "");
    const emailWasChanged = isEmailChanged;

    setConfirmEmailModal(false);
    setSaving(true);
    setStatus("idle");
    setMessage("");

    try {
      await updateProfile({ email: email.trim(), phone: phoneDigits });
      setCustomEmail(null);
      setCustomPhone(null);
      setStatus("success");
      setMessage(
        emailWasChanged
          ? "Dados atualizados com sucesso! As chaves PIX relacionadas ao e-mail anterior foram desativadas."
          : "Dados atualizados com sucesso!",
      );
    } catch (err: unknown) {
      setStatus("error");
      if (isAxiosError<{ message?: string | string[] }>(err)) {
        const apiMsg = err.response?.data?.message;
        setMessage(
          Array.isArray(apiMsg)
            ? apiMsg.join(" ")
            : apiMsg || "Erro ao atualizar dados.",
        );
      } else {
        setMessage("Erro ao atualizar dados.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("idle");
    setMessage("");

    const phoneDigits = phone.replace(/\D/g, "");
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      setStatus("error");
      setMessage("Informe um telefone válido com DDD (10 ou 11 dígitos).");
      return;
    }

    if (isEmailChanged) {
      setConfirmEmailModal(true);
      return;
    }

    await executeSave();
  };

  return (
    <>
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-col gap-6"
      >
        <div className="flex items-center gap-2 text-indigo-600 mb-2">
          <User className="w-5 h-5" />
          <h3 className="font-semibold text-gray-900">Dados Pessoais</h3>
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between items-center">
              <label className="text-sm font-semibold text-gray-800">
                CPF/CNPJ
              </label>
              <div className="flex items-center gap-1 text-xs font-medium text-gray-600">
                <Lock className="w-3 h-3" />
                <span>Somente leitura</span>
              </div>
            </div>
            <Input
              value={user?.document || ""}
              disabled
              className="bg-gray-100 text-gray-700 font-medium cursor-not-allowed border-gray-200 disabled:opacity-100"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Input
              label="E-mail"
              type="email"
              value={email}
              onChange={(e) => setCustomEmail(e.target.value)}
              iconLeft={<Mail className="w-5 h-5" />}
              required
            />
            {isEmailChanged && (
              <div
                role="alert"
                className="bg-amber-50 border border-amber-200 text-amber-800 p-3 rounded-lg flex items-start gap-2.5 text-xs leading-relaxed"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  <strong>Atenção:</strong> ao alterar seu e-mail, qualquer chave
                  PIX relacionada ao e-mail anterior será desativada (excluída).
                </span>
              </div>
            )}
          </div>

          <Input
            label="Telefone"
            type="tel"
            placeholder="(11) 99999-9999"
            maxLength={15}
            value={phone}
            onChange={(e) => setCustomPhone(formatPhone(e.target.value))}
            iconLeft={<Phone className="w-5 h-5" />}
            required
          />
        </div>

        {status === "success" && (
          <div className="bg-emerald-50 text-emerald-700 p-3 rounded-lg flex items-center gap-2 text-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {status === "error" && (
          <div className="bg-red-50 text-red-600 p-3 rounded-lg flex items-center gap-2 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        <div className="flex justify-end items-center gap-3 mt-2">
          <Button
            type="button"
            onClick={handleReset}
            disabled={saving || (!hasChanges && status === "idle")}
            className="bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 gap-2 disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" />
            Limpar alterações
          </Button>
          <Button
            type="submit"
            disabled={saving || !hasChanges}
            className="bg-indigo-600 hover:bg-indigo-700 gap-2 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? "Salvando..." : "Salvar Alterações"}
          </Button>
        </div>
      </form>

      {confirmEmailModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-email-change-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl max-w-md w-full p-6 flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4
                  id="confirm-email-change-title"
                  className="text-base font-bold text-gray-900"
                >
                  Confirmar alteração de e-mail
                </h4>
                <p className="text-sm text-gray-600 mt-1 leading-relaxed">
                  Ao alterar o seu e-mail de{" "}
                  <strong className="text-gray-900">{savedEmail}</strong> para{" "}
                  <strong className="text-gray-900">{email.trim()}</strong>,
                  qualquer <strong>chave PIX relacionada ao e-mail anterior será desativada (excluída)</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 mt-2">
              <Button
                type="button"
                onClick={() => setConfirmEmailModal(false)}
                disabled={saving}
                className="bg-white hover:bg-gray-100 text-gray-700 border border-gray-300"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={() => void executeSave()}
                disabled={saving}
                className="bg-amber-600 hover:bg-amber-700 text-white gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirmar e Salvar
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
