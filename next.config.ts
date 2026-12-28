import type { NextConfig } from "next";

// CSP sem nonce (não há middleware.ts nesta app pra gerar/propagar um por
// requisição) — 'unsafe-inline' em script-src é necessário pelo script
// inline de tema em src/app/layout.tsx. As demais diretivas (frame-ancestors,
// object-src, base-uri, form-action) já cobrem clickjacking, plugins
// legados e sequestro de formulário/base mesmo sem restringir script-src.
// 'unsafe-eval' só em desenvolvimento — o React usa eval() em dev para
// reconstruir call stacks (nunca em produção); sem isso o Fast Refresh quebra.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // geolocation=(self) — usada pelos botões "usar minha localização atual"
  // (admin) e "perto de mim" (/agendar); câmera/microfone seguem bloqueados.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Content-Security-Policy", value: CSP },
];

const nextConfig: NextConfig = {
  // Empacota só o necessário pra rodar (server + node_modules realmente
  // usados) em .next/standalone — é o que o Dockerfile multi-stage copia
  // pro estágio final, evitando levar node_modules inteiro (com devDeps)
  // pra imagem de produção.
  output: "standalone",
  experimental: {
    // Build em container (Coolify/Docker): cada build parte de uma camada
    // limpa, então o cache em disco do Turbopack nunca é reaproveitado e só
    // consome memória/IO extra. E um único worker de coleta/geração de
    // páginas mantém o pico de RAM baixo (servidores pequenos matavam o
    // build por falta de memória logo após o TypeScript).
    turbopackFileSystemCacheForBuild: false,
    cpus: 1,
    serverActions: {
      bodySizeLimit: "3mb",
    },
  },
  // O site de vendas morava em /sistema; hoje é a página inicial do domínio.
  async redirects() {
    return [{ source: "/sistema", destination: "/", permanent: true }];
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
