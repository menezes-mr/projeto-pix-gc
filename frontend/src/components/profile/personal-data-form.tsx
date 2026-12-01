"use client";

import React, { useState } from "react";
import { User, Lock, Mail, Phone, Loader2, CheckCircle2, AlertCircle, RotateCcw } from "lucide-react";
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
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const savedEmail = user?.email || "";
  const savedPhone = formatPhone(user?.phone || "");
  const email = customEmail ?? savedEmail;
  const phone = customPhone ?? savedPhone;
  const hasChanges = email !== savedEmail || phone !== savedPhone;

  const handleReset = () => {
    setCustomEmail(null);
    setCustomPhone(null);
    setStatus("idle");
    setMessage("");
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

    setSaving(true);

    try {
      await updateProfile({ email: email.trim(), phone: phoneDigits });
      setCustomEmail(null);
      setCustomPhone(null);
      setStatus("success");
      setMessage("Dados atualizados com sucesso!");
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

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-col gap-6">
      <div className="flex items-center gap-2 text-indigo-600 mb-2">
        <User className="w-5 h-5" />
        <h3 className="font-semibold text-gray-900">Dados Pessoais</h3>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between items-center">
            <label className="text-sm font-semibold text-gray-800">CPF/CNPJ</label>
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

        <Input
          label="E-mail"
          type="email"
          value={email}
          onChange={(e) => setCustomEmail(e.target.value)}
          iconLeft={<Mail className="w-5 h-5" />}
          required
        />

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
  );
}
