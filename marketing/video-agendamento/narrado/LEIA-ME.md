# Vídeo narrado (38 s, 9:16)

Versão atual do vídeo do agendamento. As telas do sistema são gravadas do app real; studio, cliente, perfil do
Instagram são fictícios. As fotos de unhas são de terceiros, CC BY 2.0: o crédito em `fotos/CREDITOS.md` é
obrigatório ao publicar, ou troque pelas fotos do studio. O toque é uma bolinha; a mão só segura o aparelho. A mão é 3D (`whorl-hand` + `whorl-three`, licença MIT) e a voz é sintética
(Kokoro, `pf_dora`).

| Arquivo | O que faz |
|---|---|
| `voz.py`, `voz/` | falas da narração; `voz/` tem o resultado pronto |
| `maos/`, `f.js`, `lx.py` | poses, cor da pele e esmalte (`julM.json`, `camM.json`) e as imagens prontas |
| `rec.js` | usa o app no ritmo de uma pessoa e grava cada quadro (`D` = banco local, `SENHA` = senha do usuário local) |
| `tel.js`, `tel.html`, `ig.html` | tela bloqueada, WhatsApp e perfil do studio |
| `fotos.py`, `fotos/` | recorte e crédito das fotos de unhas |
| `compor.py` | junta tela, mão, bolinha do toque, fundo e legendas; `DUR` define o tempo de cada cena |
| `audio.py` | narração, trilha baixa e sons de toque |

Os scripts foram rodados numa pasta só, com as imagens em PNG e as falas em WAV: para refazer, converta `maos/`, `fotos/`
e `voz/`, sirva `f.html`, `three`, `whorl-hand` e `whorl-three` na porta 8099 e ajuste o caminho `F` de `compor.py`.
`rec.js` apaga e recria agendamentos: use só com o banco local.
