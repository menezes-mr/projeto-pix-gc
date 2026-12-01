"use client";

import React, { useState } from "react";
import { Eye, EyeOff, Zap } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";

export function BalanceCard() {
  const { user } = useAuth();
  const [showBalance, setShowBalance] = useState(true);

  const formattedBalance = (user?.balance ?? 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

  const formattedLimit = (user?.dailyLimit ?? 1000).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

  return (
    <div className="w-full bg-gradient-to-r from-[#3b3c5a] via-[#484ea3] to-[#5b63e4] rounded-2xl p-6 text-white shadow-lg relative overflow-hidden">
      <div className="flex items-center justify-between mb-2">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-white/90">Saldo disponível</span>
            {user?.role && (
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white/20 text-white">
                {user.role}
              </span>
            )}
          </div>
          {user?.accountNumber && (
            <span className="text-xs text-white/80 font-medium mt-0.5">
              Agência {user.agency || "0001"} • Conta {user.accountNumber}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowBalance(!showBalance)}
          className="text-white/85 hover:text-white transition-colors cursor-pointer"
        >
          {showBalance ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
        </button>
      </div>

      <div className="mb-6">
        <h2 className="text-4xl font-bold tracking-tight">
          {showBalance ? formattedBalance : "R$ •••••"}
        </h2>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-2 bg-white/15 px-3 py-1.5 rounded-full text-xs font-medium">
          <Zap className="w-3 h-3 text-emerald-300 fill-emerald-300" />
          <span className="text-white/95">
            Limite Diário PIX: <strong className="text-white">{formattedLimit}</strong>
          </span>
        </div>
        <span className="text-xs font-extrabold tracking-tight text-white/85">
          Uru<span className="text-emerald-300">Bank</span>
        </span>
      </div>
    </div>
  );
}
