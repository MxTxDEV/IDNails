import { runSampleData, removeSampleData } from "../src/lib/sample-data";
import { prisma } from "../src/lib/prisma";

/**
 * Popula (ou remove) os dados de exemplo (serviços, produtos, clientes e atendimentos) para a empresa mais antiga
 * cadastrada (ambiente local de desenvolvimento costuma ter só uma).
 *   pnpm db:sample-data          -> cria serviços, clientes e atendimentos
 *   pnpm db:sample-data --remove -> apaga tudo que foi criado por ele
 */
const remove = process.argv.includes("--remove");

async function main() {
  const company = await prisma.company.findFirstOrThrow({ orderBy: { createdAt: "asc" }, select: { id: true } });
  return remove ? removeSampleData(company.id) : runSampleData(company.id);
}

main()
  .then((result) => {
    console.log(remove ? "Dados de exemplo removidos:" : "Dados de exemplo criados:");
    console.table(result);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
