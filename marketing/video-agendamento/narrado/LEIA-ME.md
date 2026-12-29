# Vídeo narrado (38 s, 9:16)

Versão atual do vídeo do agendamento. As telas do sistema são gravadas do app real; studio, cliente, perfil do
Instagram são fictícios. As fotos de unhas são de terceiros, CC BY 2.0: o crédito em `fotos/CREDITOS.md` é
obrigatório ao publicar, ou troque pelas fotos do studio. O toque é uma bolinha; a mão só segura o aparelho. A mão é 3D (`whorl-hand` + `whorl-three`, licença MIT).

| Arquivo | O que faz |
|---|---|
| `voz/narracao.mp3` | narração feita no ElevenLabs |
| `alinha.py` | acha o tempo de cada frase no áudio (compara com uma voz Kokoro) |
| `hk/` | abertura do caderno: `node hk/hook.js` gera os quadros |
| `maos/`, `f.js`, `lx.py` | poses, cor da pele e esmalte (`julM.json`, `camM.json`) e as imagens prontas |
| `rec.js` | usa o app no ritmo de uma pessoa e grava cada quadro (`D` = banco local, `SENHA` = senha do usuário local) |
| `tel.js`, `tel.html`, `ig.html` | tela bloqueada, WhatsApp e perfil do studio |
| `fotos.py`, `fotos/` | recorte e crédito das fotos de unhas |
| `compor.py` | junta tela, mão, bolinha do toque, fundo e legendas; `INI` e `LEG` definem o tempo das cenas e das legendas |
| `audio.py` | narração, trilha baixa e sons de toque |

Os scripts foram rodados numa pasta só, com as imagens em PNG e a narração em WAV (`el48.wav`, 48 kHz): para refazer, converta `maos/`, `fotos/`
e `voz/`, sirva `f.html`, `three`, `whorl-hand` e `whorl-three` na porta 8099 e ajuste o caminho `F` de `compor.py`.
`rec.js` apaga e recria agendamentos: use só com o banco local.

Legenda só onde a tela não mostra a fala: com mensagem, selo ou cartão dizendo o mesmo, fica sem legenda.
