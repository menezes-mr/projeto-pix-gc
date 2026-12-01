import { AuthContainer } from "@/components/auth/auth-container";
import { UruBankLogo } from "@/components/brand/urubank-logo";
import { ShieldCheck, Zap, Clock } from "lucide-react";

export default function Home() {
  return (
    <main className="flex-1 bg-gradient-to-br from-slate-50 via-indigo-50/40 to-emerald-50/30 flex flex-col items-center justify-center min-h-screen p-4 md:p-8">
      <div className="w-full max-w-7xl mx-auto flex flex-col lg:flex-row items-center justify-center gap-12">
        <div className="flex-1 flex flex-col items-center lg:items-start gap-5 lg:pr-12 text-center lg:text-left">
          <UruBankLogo size="lg" />

          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight max-w-lg hidden lg:block">
            Seu banco digital com{" "}
            <span className="text-indigo-600">PIX instantâneo</span> e segurança
            em cada transação.
          </h1>

          <p className="text-gray-600 max-w-md mx-auto lg:mx-0 text-sm sm:text-base leading-relaxed hidden lg:block">
            Conta digital completa no UruBank: transferências em segundos, Pix
            Copia e Cola, agendamentos, gestão de cotitulares e proteção
            antifraude em tempo real.
          </p>

          <div className="hidden lg:flex flex-wrap gap-3 mt-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-700 shadow-xs">
              <Zap className="w-3.5 h-3.5 text-indigo-600" />
              PIX Instantâneo 24h
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-700 shadow-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Proteção Antifraude
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-700 shadow-xs">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              Agendamento Automático
            </span>
          </div>
        </div>

        <div className="flex-1 w-full max-w-md">
          <AuthContainer />
        </div>
      </div>
    </main>
  );
}
