"use client";

import React, { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { StepKey } from "./steps/step-key";
import { StepValue } from "./steps/step-value";
import { StepConfirm } from "./steps/step-confirm";
import { Button } from "@/components/ui/button";
import { PixReceipt, type PixTransaction } from "@/components/pix/pix-receipt";

import axios from "axios";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/auth-context";
import { getCurrentCoordinates, LocationError } from "@/lib/geolocation";

interface Recipient {
  chavePix: string;
  tipoChave: string;
  nomeCompleto: string;
  documentoMascarado: string;
}

export function PixTransferFlow({ onCompleted }: { onCompleted?: () => void }) {
  const { refreshAccount, user } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [amount, setAmount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const [transaction, setTransaction] = useState<PixTransaction | null>(null);
  const [valorFixo, setValorFixo] = useState<number | null>(null);

  const handleNextKey = (rec: Recipient, valor?: number) => {
    setRecipient(rec);
    setValorFixo(valor ?? null);
    setStep(2);
  };

  const handleNextValue = (val: number, date: string | null) => {
    setAmount(val);
    setScheduledAt(date);
    setStep(3);
  };

  const handleConfirm = async () => {
    if (!recipient) return;
    setLoading(true);
    setError("");
    try {
      const coords = await getCurrentCoordinates().catch(() => null);
      const response = await api.post<PixTransaction>(
        "/pix/transferencia",
        {
          chavePixDestino: recipient.chavePix,
          valor: amount,
          ...(scheduledAt
            ? { dataAgendamento: new Date(scheduledAt).toISOString() }
            : {}),
          ...(coords
            ? { latitude: coords.latitude, longitude: coords.longitude }
            : {}),
        },
        { timeout: 35000 },
      );
      setTransaction(response.data);
      await refreshAccount();
      onCompleted?.();
      setStep(4);
    } catch (err: unknown) {
      if (err instanceof LocationError) {
        setError(err.message);
      } else if (axios.isAxiosError(err)) {
        setError(
          !err.response || err.response.status >= 500
            ? "Não foi possível confirmar a transferência. Confira o extrato antes de tentar novamente."
            : err.response.data?.message || "Erro ao transferir",
        );
      } else {
        setError("Erro ao transferir");
      }
    } finally {
      setLoading(false);
    }
  };

  const resetFlow = () => {
    setStep(1);
    setRecipient(null);
    setAmount(0);
    setScheduledAt(null);
    setTransaction(null);
    setValorFixo(null);
  };

  const stepTitles = {
    1: "Passo 1 de 3: Identificar Destinatário",
    2: "Passo 2 de 3: Inserir Valor e Data",
    3: "Passo 3 de 3: Revisão do Pix",
    4: "Transferência Realizada",
  };

  const stepProgress = {
    1: "33%",
    2: "66%",
    3: "100%",
    4: "100%",
  };

  if (user?.role === "DEPENDENTE") {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 flex flex-col items-center justify-center text-center gap-3 min-h-[280px]">
        <h3 className="text-lg font-bold text-gray-900">
          Modo de Consulta Supervisionada (DEPENDENTE)
        </h3>
        <p className="text-sm text-gray-500 max-w-md">
          Na conta <strong>C/C {user.accountNumber}</strong>, seu papel é{" "}
          <strong>DEPENDENTE</strong>. Você pode consultar o saldo, o extrato e
          as chaves PIX da conta ao lado, mas o envio de transferências é
          restrito a Titulares e Operadores.
        </p>
      </div>
    );
  }

  if (step === 4) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 flex flex-col items-center justify-center gap-6">
        <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div className="flex flex-col items-center gap-2">
          <h2 className="text-2xl font-bold text-gray-900">
            {scheduledAt ? "Pix agendado" : "Transferência concluída"}
          </h2>
          <p className="text-gray-500 text-center">
            {scheduledAt
              ? "O comprovante do agendamento está disponível abaixo."
              : "O comprovante da transferência está disponível abaixo."}
          </p>
        </div>
        {transaction && (
          <PixReceipt
            transaction={transaction}
            accountId={user?.contaId}
            authenticatedUserName={user?.name}
            recipientName={recipient?.nomeCompleto}
            originAccount={
              user?.contaId
                ? {
                    contaId: user.contaId,
                    agencia: user.agency,
                    numeroConta: user.accountNumber,
                  }
                : undefined
            }
          />
        )}
        <Button
          onClick={resetFlow}
          className="mt-4 bg-gray-900 hover:bg-black text-white w-full max-w-xs"
        >
          Nova Transferência
        </Button>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 flex flex-col overflow-hidden">
      <div className="p-6 border-b border-gray-100 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold">
              {step}
            </div>
            <h3 className="font-bold text-gray-900 text-sm sm:text-base">
              {stepTitles[step]}
            </h3>
          </div>
          <span className="text-xs font-semibold text-gray-500">
            Etapa {stepProgress[step]}
          </span>
        </div>
        <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden">
          <div
            className="bg-indigo-600 h-full transition-all duration-500"
            style={{ width: stepProgress[step] }}
          />
        </div>
      </div>

      <div className="flex-1">
        {step === 1 && <StepKey onNext={handleNextKey} />}
        {step === 2 && recipient && (
          <StepValue
            recipient={recipient}
            valorFixo={valorFixo}
            onNext={handleNextValue}
            onBack={() => setStep(1)}
          />
        )}
        {step === 3 && recipient && (
          <StepConfirm
            recipient={recipient}
            amount={amount}
            scheduledAt={scheduledAt}
            onNext={handleConfirm}
            loading={loading}
            error={error}
            onBack={() => setStep(2)}
          />
        )}
      </div>
    </div>
  );
}
