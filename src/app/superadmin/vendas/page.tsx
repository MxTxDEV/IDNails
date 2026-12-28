import { requireSuperAdmin } from "@/lib/require-admin";
import { CHECKOUT_KEYS, getPlatformSetting } from "@/lib/platform-settings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckoutLinksForm } from "./checkout-links-form";

export default async function SuperAdminSalesPage() {
  await requireSuperAdmin();
  const [anual, mensal] = await Promise.all([getPlatformSetting(CHECKOUT_KEYS.anual), getPlatformSetting(CHECKOUT_KEYS.mensal)]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Vendas</h1>
        <p className="text-sm text-foreground-muted">Para onde vai cada botão de compra do site. A mudança vale na hora, sem novo deploy.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Links de checkout</CardTitle>
        </CardHeader>
        <CardContent>
          <CheckoutLinksForm anual={anual ?? ""} mensal={mensal ?? ""} />
        </CardContent>
      </Card>
    </div>
  );
}
