/**
 * Roda uma vez quando o servidor sobe — só no runtime Node e nunca durante o `next build`.
 *  • garante a conta SUPERADMIN da plataforma (idempotente; ver src/lib/seed.ts);
 *  • em produção, liga o agendador embutido dos lembretes automáticos do WhatsApp (src/lib/scheduler.ts).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  // Sem await: o servidor não pode ficar esperando (nem cair) por causa do banco na subida.
  void import("@/lib/seed")
    .then(({ ensureSuperAdmin }) => ensureSuperAdmin())
    .then(({ email, created, generatedPassword }) => {
      if (!created) return;
      console.log(`[bootstrap] conta Super Admin criada: ${email}`);
      if (generatedPassword) {
        console.log(`[bootstrap] senha inicial gerada (só aparece aqui, troque no primeiro acesso): ${generatedPassword}`);
      }
    })
    .catch((error) => console.error("[bootstrap] não foi possível garantir a conta Super Admin:", error));

  if (process.env.NODE_ENV !== "production") return;

  const { startBuiltInScheduler } = await import("@/lib/scheduler");
  startBuiltInScheduler();
}
