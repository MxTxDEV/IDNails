import { randomBytes } from "crypto";

/**
 * Gera uma senha aleatória segura para uma conta criada pelo seed. Nunca um
 * valor fixo no código-fonte — quem popular um ambiente novo recebe a senha
 * gerada de volta (saída do CLI) e deve guardá-la, já que ela não é
 * reexibida depois.
 */
export function generateSeedPassword(): string {
  return randomBytes(9).toString("base64url");
}
