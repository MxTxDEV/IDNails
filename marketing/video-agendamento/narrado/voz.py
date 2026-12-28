import soundfile as sf,sys
from kokoro_onnx import Kokoro
k=Kokoro('kokoro.onnx','voices.bin')
F=["A Júlia viu as fotos do salão no Instagram, e adorou. E ali na baio, tinha um link pra marcar horário.",
"Ela abriu, e escolheu a manicure.",
"Olhou os serviços com calma, e ficou com a esmaltação em gel.",
"Viu um dia, viu outro... e pegou terça-feira, às duas e quinze da tarde.",
"Conferiu tudo, e pediu o horário. Sem precisar esperar ninguém responder.",
"Do outro lado, a Camila tava no meio de um atendimento. E o celular avisou.",
"Ela abriu a agenda, viu quem era, confirmou... e voltou pro trabalho.",
"Na terça, duas horas antes, a Júlia recebeu o lembrete no uatizápi. Um toque, e tá confirmado.",
"Ai Dí Neils. Sua cliente agenda. Você atende. Clique em Saiba Mais."]
#F8="Ai Dí Neils. Sua cliente agenda. Você atende. Clique em Saiba Mais."
for i,f in enumerate(F):
    a,r=k.create(f,voice='pf_dora',speed=.92,lang='pt-br');sf.write(f'v{i}.wav',a,r);print(i,round(len(a)/r,2),k.tokenizer.phonemize(f,'pt-br')[:150])
