import { runSeed } from "../src/lib/seed";
import { prisma } from "../src/lib/prisma";

runSeed()
  .then((result) => {
    if (result.credentials.superAdmin) {
      console.log(`Super Admin criado: ${result.credentials.superAdmin.email}`);
      if (result.credentials.superAdmin.generatedPassword) {
        console.log(`Senha inicial do Super Admin: ${result.credentials.superAdmin.generatedPassword}`);
      }
    } else {
      console.log("Super Admin não criado (já existia, ou SUPERADMIN_EMAIL não foi definido).");
    }
    if (result.credentials.companyAccounts) {
      console.log(
        `Empresa (${result.company}) — contas criadas: ${result.credentials.companyAccounts.emails.join(", ")} / senha: ${result.credentials.companyAccounts.password}`
      );
    } else {
      console.log(`Empresa (${result.company}) já existia — senhas não alteradas.`);
    }
    console.log("Seed concluído.");
    console.log("IMPORTANTE: guarde as senhas acima agora — senhas geradas aleatoriamente não são reexibidas depois.");
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
