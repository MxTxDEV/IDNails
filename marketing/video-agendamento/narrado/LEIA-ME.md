# Vídeo narrado, com mãos no celular (56 s, 9:16)

Versão atual do vídeo do agendamento. As telas do sistema são gravadas do app real; studio, cliente, perfil do
Instagram e fotos são fictícios. As mãos são 3D (`whorl-hand` + `whorl-three`, licença MIT) e a voz é sintética
(Kokoro, `pf_dora`).

| Arquivo | O que faz |
|---|---|
| `voz.py`, `voz/` | falas da narração; `voz/` tem o resultado pronto |
| `maos/`, `f.js`, `lx.py` | poses, cor da pele e esmalte (`jul*.json`, `cam*.json`) e as imagens prontas |
| `rec.js` | usa o app no ritmo de uma pessoa e grava cada quadro (`D` = banco local, `SENHA` = senha do usuário local) |
| `tel.js`, `tel.html`, `ig.html` | tela bloqueada, WhatsApp e perfil do studio |
| `compor.py` | junta tela, mãos, fundo e legendas em quadros |
| `audio.py` | narração, trilha baixa e sons de toque |

Os scripts foram rodados numa pasta só, com as imagens em PNG e as falas em WAV: para refazer, converta `maos/`, `fotos/`
e `voz/`, sirva `f.html`, `three`, `whorl-hand` e `whorl-three` na porta 8099 e ajuste o caminho `F` de `compor.py`.
`rec.js` apaga e recria agendamentos: use só com o banco local.
