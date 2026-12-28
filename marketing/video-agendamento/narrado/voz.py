import soundfile as sf,sys
from kokoro_onnx import Kokoro
k=Kokoro('kokoro.onnx','voices.bin')
F=["A Júlia viu as unhas no Instagram, amou, e clicou no link da baio.",
"Abriu, e escolheu a manicure.",
"Escolheu a esmaltação em gel.",
"Achou um horário bom: terça, às duas e quinze.",
"E pediu. Sem esperar ninguém responder.",
"A Camila tava atendendo, e o celular avisou.",
"Ela confirmou, e voltou pro trabalho.",
"Duas horas antes, a Júlia recebe o lembrete, e confirma com um toque.",
"Ai Dí Neils. Sua cliente agenda. Você atende. Clique em Saiba Mais."]
#F8="Ai Dí Neils. Sua cliente agenda. Você atende. Clique em Saiba Mais."
for i,f in enumerate(F):
    a,r=k.create(f,voice='pf_dora',speed=1.0,lang='pt-br');sf.write(f'v{i}.wav',a,r);print(i,round(len(a)/r,2),k.tokenizer.phonemize(f,'pt-br')[:150])
