# Vídeo "Sua cliente agenda. Você atende." (25 s, 9:16)

> Versão atual, com narração e mãos no celular: pasta `narrado/`. O que segue é a primeira montagem, de 25 s.

`node montar.js saida.mp4` monta o vídeo (precisa de ffmpeg, Playwright e numpy). As telas do sistema são capturas
reais, com studio e cliente fictícios. As fotos do Instagram são desenhos: troque pelas fotos do studio.

Cenas filmadas ou geradas: salve em `cenas-reais/`, na vertical, com pelo menos a duração abaixo.

| Arquivo | Tempo | O que aparece |
|---|---|---|
| `cena-1.mp4` | 2,2 s | Cliente no sofá, rolando fotos no celular, sorri |
| `cena-2.mp4` | 1,6 s | Manicure pintando a unha de outra cliente; o celular acende na mesa, ela olha e continua |
| `cena-3.mp4` | 1,6 s | A mesma cliente na rua, olha o celular na mão |
| `cena-4.mp4` | 2 s | A cliente entra no salão e a manicure a recebe |
| `cena-5.mp4` | 2 s | Close nas mãos durante o atendimento |

Mesma roupa da cliente nas cenas 3, 4 e 5. O som das cenas não é usado: a trilha é a de `som.py`.
