import { requireSuperAdmin } from "@/lib/require-admin";
import { PLATFORM_KEYS, getPlatformSecret, getPlatformSetting } from "@/lib/platform-settings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { WhatsappIntegrationForm } from "./whatsapp-integration-form";

export default async function SuperAdminWhatsappPage() {
  await requireSuperAdmin();
  const [apiUrl, apiKey] = await Promise.all([
    getPlatformSetting(PLATFORM_KEYS.evolutionApiUrl),
    getPlatformSecret(PLATFORM_KEYS.evolutionApiKey),
  ]);
  const configured = !!apiUrl && !!apiKey;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">WhatsApp</h1>
        <p className="text-sm text-foreground-muted">
          Servidor Evolution API compartilhado por todas as empresas. Cada empresa conecta o próprio número, lendo o QR
          code em &quot;WhatsApp&quot; no painel dela.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Integração <Badge variant={configured ? "success" : "warning"}>{configured ? "Configurada" : "Não configurada (modo mock)"}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <WhatsappIntegrationForm apiUrl={apiUrl ?? ""} hasKey={!!apiKey} configured={configured} />
        </CardContent>
      </Card>
    </div>
  );
}
