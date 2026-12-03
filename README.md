# RUNLAB Studio

Estúdio de figurinhas para corrida e painel demonstrativo de análise. O acesso de visitante é livre e o Estúdio exporta imagens localmente, sem conta ou envio dos dados a servidores.

React, TypeScript, Vite, Tailwind CSS, React Router e Lucide. A leitura FIT usa `fit-file-parser` e a leitura XML usa `fast-xml-parser`. Percursos GPS válidos são projetados e desenhados em SVG local; criações manuais mantêm uma linha explicitamente ilustrativa. O projeto roda sem backend, credenciais ou serviços de imagem, mapa e fontes.

## Executar

Use Node.js 24 LTS ou Node.js 22.12+ da série 22 e npm. Na pasta do projeto:

```sh
npm ci
npm test
npm run dev
```

`npm test` cobre importação FIT/TCX, normalização de atividades, distância, tempo, pace, personalização, histórico, rascunhos, exportação, validação de fotos e enquadramento. `npm run lint` verifica o código, `npm run build` checa tipos e gera `dist/`, e `npm run preview` serve esse build para conferência local. Os testes automatizados, lint e build não substituem os testes visuais, funcionais, de acessibilidade ou em aparelhos reais.

| Rota | Tela |
| --- | --- |
| `/` | Início com amostras e links para os dois módulos |
| `/estudio` | Editor manual, cálculo de ritmo, três templates e personalização da prévia 9:16 |
| `/analises` | Importação local de FIT/TCX e resumo de métricas básicas |
| `/historico` | Estado vazio |
| `/perfil` | Preferências e zonas cardíacas |
| `/entrar` | Tela demonstrativa de conta |
| Outras | Página 404 com volta ao Início |

No Estúdio, os mesmos dados alimentam Minimal, Performance e Clean. É possível ajustar título, data, métricas opcionais, cores compatíveis, visibilidade e organização. A troca de aparência ou formato não altera distância, tempo nem o pace calculado.

### Fotografias e enquadramento

O usuário pode selecionar localmente fotografias JPEG/JPG, PNG ou WebP de até **15 MB e 80 megapixels**. SVG e HEIC/HEIF não são aceitos. O navegador aplica a orientação da imagem, inclusive metadados EXIF, e reduz internamente o maior lado para 4096 px quando necessário para tornar a edição mais segura em memória. A proporção original nunca é esticada.

A foto pode ser substituída, removida, centralizada e restaurada. O enquadramento usa foco normalizado e zoom de 1× a 3×: arraste na prévia com mouse ou um dedo, ou use o slider acessível. Story e Feed recalculam automaticamente o recorte para suas proporções. Escurecimento e gradiente controlam a legibilidade; a guia tracejada existe apenas no editor e não entra no PNG. Pinça para zoom não foi implementada, pois o slider oferece um comportamento consistente entre navegadores.

A fotografia fica somente na aba atual. Ela não é enviada, não entra no `localStorage`, não vira Base64 e precisa ser selecionada novamente após fechar ou recarregar. Dados, métricas e personalização continuam recuperáveis pelo rascunho existente sem URL quebrada.

### Exportação de imagens

O Estúdio gera três modalidades reais de PNG:

| Formato | Saída |
| --- | --- |
| PNG transparente | Canal alfa real e área recortada aos elementos visíveis, com margem |
| Story | 1080 × 1920 px, proporção 9:16 e fundo do template |
| Feed | 1080 × 1350 px, proporção 4:5 e composição reorganizada |

A composição é criada no próprio navegador a partir de uma única fonte visual: o mesmo SVG vetorial que aparece na prévia é desenhado no Canvas na resolução final e codificado como PNG. Geometria, tipografia, barras decorativas, logomarca, cores e formato deixam, portanto, de ser reconstruídos por um segundo layout de exportação. A fotografia continua abaixo desse SVG e usa o mesmo cálculo normalizado de recorte, zoom, foco e contraste nos dois destinos. Não há serviço externo de imagem, upload ou armazenamento do arquivo. URLs temporárias são revogadas após o uso.

Story e Feed incorporam a fotografia enquadrada, o contraste e as métricas. O PNG transparente mantém somente elementos e textos da figurinha, mesmo quando existe uma foto selecionada. O botão **Compartilhar** usa Web Share API com arquivo PNG somente após toque/clique explícito; quando o navegador não oferece esse recurso, o download permanece disponível. Isso não publica automaticamente no Instagram.

Chrome/Chromium desktop foi exercitado com upload, enquadramento, download e decodificação dos arquivos; toque e Web Share foram verificados por emulação. As larguras de 360, 390, 768 e 1280 px foram testadas no Chromium, mas isso não equivale a um aparelho real. Safari/iOS, compartilhamento nativo real, outros navegadores móveis e a prévia da Vercel ainda precisam de validação manual. Em PNG transparente, o contraste final depende do fundo onde a figurinha será aplicada.

### Modelos prontos e gráfico de tiros

Em **Modelos prontos**, escolha **Clássico**, **Desempenho**, **Percurso GPS**, **Minimalista**, **Resumo completo** ou **Intervalados**. As miniaturas usam os valores disponíveis na edição. Percurso GPS requer uma rota real. Intervalados requer uma figurinha criada com tiros selecionados em Análises. O visual de qualquer modelo pode ser salvo separadamente em **Modelos personalizados**.

O gráfico mantém a ordem dos tiros e usa a distância e o tempo efetivos, incluindo correções manuais. Cada barra representa a velocidade média do tiro em relação à mais alta da seleção, com uma base mínima de 10% da largura. O resumo soma distâncias e tempos e calcula o pace pelo tempo total dividido pela distância total. Você pode alterar fundo, cor de destaque, cor do texto, densidade das linhas, distância individual e resumo. Acima de 20 tiros, escolha e exporte uma página por vez. As barras de todas as páginas usam a mesma escala.

### Personagens animados e vídeo

Em **Personagem animado**, escolha Corrida, Ciclismo ou Musculação. Ajuste cor, tamanho, posição, velocidade e visibilidade. O personagem é vetorial e permanece no lugar. A composição estática, incluindo foto, métricas e percurso, é compartilhada entre prévia, PNG e vídeo. A prévia respeita a preferência de movimento reduzido. O PNG usa uma pose fixa.

Na prévia, toque no personagem e arraste-o com um dedo. Enquanto mantém o primeiro dedo sobre a composição, aproxime ou afaste o segundo para mudar o tamanho. No desktop, também é possível arrastar com o mouse. Toque fora para tirar a seleção. Os controles de posição e tamanho continuam disponíveis, e a borda de seleção fica fora da exportação.

Em Story ou Feed, **Baixar MP4 animado** grava no dispositivo um vídeo H.264 sem áudio com alguns ciclos do personagem, com alvo de 30 quadros/s. Mantenha a aba visível durante a gravação. O vídeo exige Canvas com captura e MediaRecorder MP4 H.264. Se o navegador não tiver suporte, a exportação PNG continua disponível. Chromium desktop foi validado com arquivos MP4 reais. Chrome Android, Samsung Internet, Safari iOS e upload no Instagram aguardam teste em aparelho físico.

### Modelos personalizados

Em **Modelos personalizados**, dê um nome ao visual atual e salve-o. A biblioteca oferece miniaturas, aplicação, renomeação, duplicação, atualização e exclusão com confirmação. O modelo guarda template, tipografia do template, cores, organização, visibilidade, estilo do trajeto, personagem, preferências de enquadramento da foto e formato de exportação.

Os modelos ficam separados dos rascunhos no armazenamento local deste navegador. Arquivos, fotos, métricas e coordenadas GPS ficam fora do modelo. Ao aplicar um modelo, a edição mantém a corrida atual, o recorte de privacidade e a foto já carregada. Se todas as métricas escolhidas estiverem ausentes, uma métrica disponível é mantida visível. Salvar um modelo não o torna disponível em outro dispositivo, e limpar os dados do navegador pode removê-lo.

### Importação FIT e TCX

A página **Análises** aceita um arquivo `.fit` ou `.tcx` por vez, com limite de **20 MB** e processamento máximo de 30 segundos. O conteúdo real é validado além da extensão. O arquivo fica somente na memória da aba, é processado por um Web Worker e não é enviado, salvo ou incluído em telemetria. Coordenadas GPS válidas permanecem no modelo normalizado somente em memória, sem mapa externo ou registro no console.

FIT é decodificado por `fit-file-parser` 6.2.10 em modo estrito, com estrutura completa e CRC válido. TCX é validado e lido por `fast-xml-parser` 5.12.1, sem processamento de entidades; arquivos com `DOCTYPE` ou `ENTITY` são recusados explicitamente. O modelo interno usa metros, segundos, bpm, timestamps ISO normalizados e números, nunca strings formatadas para cálculos.

Regras desta etapa:

- Distância: o resumo da sessão ou a soma das voltas tem precedência; amostras são alternativa. Divergências maiores que 1% ou 50 m geram aviso sem substituir silenciosamente o resumo.
- Tempo: tempo decorrido, tempo de cronômetro e tempo em movimento permanecem distintos. Tempo em movimento só aparece quando o arquivo o fornece de forma explícita.
- Pace: usa primeiro o tempo de cronômetro identificado e, na ausência dele, o tempo decorrido; a base é mostrada na interface.
- Frequência cardíaca: usa resumo válido e, quando ele não existe, amostras válidas. Zero, valores não finitos e valores acima de 250 bpm são ignorados.
- Elevação FIT: `session.total_ascent` e `session.total_descent`, já convertidos para metros pelo parser, têm precedência e zero é um valor válido. Na ausência de um deles, voltas só são agregadas quando distância, cronômetro ou limites temporais comprovam cobertura integral sem sobreposição; sessão e voltas nunca são somadas juntas.
- Elevação TCX: amostras de altitude absoluta continuam preservadas, mas não são transformadas por soma ingênua em subida/descida. Sem um resumo explícito reconhecido, as duas métricas permanecem indisponíveis e a interface explica a limitação.
- Timestamps: registros são ordenados e duplicatas consolidadas. Strings sem fuso horário são descartadas para não variar a duração conforme o dispositivo.

A cobertura local usa duas fixtures FIT sintéticas com CRC válido — uma referência de 10 km e outra anônima de 21,10 km, 1:50:34, 36 m de subida e 34 m de descida — e fixtures TCX v2, inclusive com altitude sem resumo acumulado. Também cobre zero válido, sessões/voltas, múltiplas sessões, pausas, campos ausentes e arquivos corrompidos. Isso demonstra os campos exercitados, não compatibilidade ampla com marcas ou todos os exportadores. Os arquivos pessoais `Zepp20261115043908.fit` e `.tcx` não estavam disponíveis neste ambiente e não foram executados nem incorporados ao repositório. Arquivos reais de relógios diferentes, Safari/iOS e Android real ainda precisam de validação pela prévia do PR.

### Da análise para o Estúdio

Depois de importar uma atividade com distância, duração e pace válidos, **Criar figurinha desta corrida** abre o mesmo Estúdio usado no fluxo manual. Um adaptador tipado transfere as métricas necessárias; em paralelo, um contexto efêmero leva somente os segmentos GPS validados, sem reler ou exigir outro upload. FC máxima e descida ficam preservadas como referência técnica enquanto não houver campos próprios nos templates. Nome do arquivo, binário, voltas e coordenadas nunca entram na URL ou no rascunho.

O estado temporário vive apenas na memória do aplicativo e sobrevive à navegação normal da aba. Ele não é colocado na URL nem salvo automaticamente. Se a página for recarregada, o Estúdio orienta a reimportação em vez de mostrar dados demonstrativos; persistência só ocorre quando o usuário ativa o rascunho local. Rascunhos antigos são migrados como edições manuais, e um rascunho existente nunca é apagado ou substituído sem confirmação.

Métricas importadas começam protegidas e identificadas pela origem FIT/TCX. Título, template, cores, organização, visibilidade, fotografia e exportação continuam disponíveis. Para alterar distância, tempo, FC, subida ou data, o usuário precisa habilitar explicitamente a edição manual; os valores originais permanecem guardados e podem ser restaurados. Ausências continuam vazias, nunca viram zero, e tempo em movimento não é transferido sem uma métrica independente.

### Gráficos, parciais e estímulos fortes

Análises reutiliza as amostras normalizadas em metros e segundos. O gráfico de ritmo usa velocidade registrada ou a variação da distância entre timestamps. Pausas conhecidas, registros estacionários e lacunas interrompem a curva de ritmo. A curva de FC usa amostras em bpm. Toque no gráfico ou mova o cursor pelo teclado para consultar o valor, o instante e a origem. A redução de densidade preserva extremos sem suavizar as medições.

As parciais interpolam cruzamentos de quilômetros entre pontos adjacentes cobertos e identificam uma eventual fração final registrada. Usam tempo decorrido, inclusive pausas cobertas, e descartam lacunas maiores que 60 s, distâncias regressivas ou saltos incompatíveis. A distância do resumo pode exceder a cobertura das parciais. FC média por trecho é uma integral trapezoidal das amostras, com pelo menos dois pares e 80% de cobertura.

Em **Estímulos fortes**, revise as sugestões vindas de etapas/vinculações FIT, voltas com recuperação marcada ou alternância sustentada de velocidade relativa. A heurística exige pelo menos dois esforços de 20 s intercalados por recuperação de 15 s, amostragem de até 15 s e contraste de velocidade de pelo menos 25%. Treinos contínuos, arquivos esparsos e padrões ambíguos podem ficar sem sugestões. Marque ou desmarque voltas, adicione trechos informando início e fim em segundos decorridos, ajuste os limites ou restaure a seleção inicial. Sobreposições e lacunas inválidas são recusadas.

Os totais dos tiros somam apenas as distâncias e tempos selecionados. O pace combinado divide o tempo total pela distância total em km. A FC média usa a cobertura temporal e a máxima usa os pares cobertos. **Criar figurinha dos tiros** transfere os totais com um título específico para o mesmo Estúdio e deixa o percurso do treino inteiro oculto. A análise acontece no dispositivo. O Estúdio só conserva os totais na sessão, e o rascunho opt-in grava os dados da figurinha.

### Trajeto GPS no Estúdio

FIT usa os graus já entregues por `fit-file-parser`; uma conversão defensiva de semicircles (`valor × 180 / 2³¹`) só ocorre quando o número ainda está fora do intervalo geográfico. TCX preserva cada `Track` de cada volta como segmento independente. Latitude/longitude finitas, inclusive zero, são aceitas dentro de ±90/±180; posições ausentes ou inválidas, duplicatas e saltos implausíveis não viram conexões enganosas.

O desenho usa projeção local com correção longitudinal pela latitude média, desembrulha o antimeridiano, aplica uma escala única, centraliza com margens e simplifica apenas a cópia visual. Pontos originais e métricas esportivas permanecem intactos. Cor, espessura, tamanho, posição, visibilidade e marcadores de início/fim usam o mesmo histórico de desfazer/refazer do editor. O mesmo SVG canônico alimenta prévia e Canvas/PNG nos formatos transparente, Story e Feed.

O usuário pode ocultar 100, 200 ou 500 metros no início e no fim. Esse recorte muda somente a geometria exibida e avisa quando o trajeto é curto demais; ele reduz exposição, mas não garante anonimato. A primeira exportação identificável da sessão pede confirmação. A rota completa fica somente em memória, não é salva automaticamente, enviada a APIs, incluída em URLs ou persistida em rascunhos. Uma nova importação sempre substitui — inclusive por `null` — a rota anterior. Atividades importadas sem GPS mostram “Percurso GPS não disponível nesta atividade.” e continuam exportáveis; no fluxo manual, o percurso decorativo é identificado como ilustrativo.

Limitações: não há mapa de ruas/satélite, GPX, rotação/opacidade/pontilhado, animação ou anonimização garantida. Arquivos reais de diferentes relógios, Safari/iOS, Android físico e a prévia hospedada ainda exigem validação manual.

### Histórico, rascunho e restauração

Os botões **Desfazer** e **Refazer** cobrem dados e aparência. Fora dos campos, use `Ctrl + Z`/`Cmd + Z` e `Ctrl + Shift + Z`/`Cmd + Shift + Z`; dentro dos inputs, o comportamento nativo de edição é preservado.

O salvamento de rascunho é opcional e começa desativado. Quando ativado, guarda apenas dados e personalização no `localStorage` daquele navegador, sem conta, servidor, fotografia ou sincronização. Ao voltar, o usuário escolhe recuperar ou começar novamente; o pace é sempre recalculado. **Restaurar padrão** preserva os dados da corrida, enquanto **Nova figurinha** pede confirmação e reinicia dados, aparência e fotografia da aba. Rascunhos são excluídos somente por uma ação separada e confirmada.

## Configuração inicial pelo usuário

- [ ] Criar ou escolher um repositório GitHub para o RUNLAB e importar os arquivos da raiz do ZIP. Preservar `.github/workflows/ci.yml` e `.gitignore`, que são arquivos ocultos em alguns gerenciadores.
- [ ] Conectar o GitHub ao Codex pelo navegador do celular e selecionar o repositório. A primeira autorização pode pedir confirmação no navegador.
- [ ] Importar esse repositório na Vercel com o preset Vite, Node 24 e saída `dist`. A autorização inicial do GitHub e a primeira implantação são etapas manuais. O `vercel.json` direciona links diretos e atualizações de rota ao React Router.
- [ ] Conferir o primeiro resultado em **Actions** no GitHub e abrir a URL real do deploy em **Deployments** na Vercel.

Se for importar via terminal em um repositório remoto vazio, extraia o ZIP e, na pasta extraída:

```sh
git init -b main
git add .
git commit -m "Implementa a etapa 1 do RUNLAB"
git remote add origin <URL-do-repositório-vazio>
git push -u origin main
```

Se o remoto já tiver arquivos, clone-o primeiro e importe os arquivos preservando o trabalho existente. Faça uma branch e um PR por mudança relevante. Inclua no PR o que mudou, os testes e o endereço da prévia quando existir. Depois que o repositório estiver conectado, use-o como fonte principal do código.

## Rotina pelo celular

Abra o repositório no Codex, envie a próxima tarefa e revise o PR no GitHub. Abra a prévia pelo check da Vercel no PR ou pelo deploy da branch em **Deployments**. Confira Início e Estúdio, inclusive abrindo `/estudio` diretamente e atualizando a página. Envie os ajustes pelo Codex e registre o resultado em [PROGRESSO.md](PROGRESSO.md).

| Ambiente | Onde é executado |
| --- | --- |
| Build local | `dist/` gerado na máquina que roda o comando. `npm run preview` permite conferir os arquivos nessa máquina |
| Prévia de PR | Deploy hospedado da branch, com endereço próprio para revisão |
| Produção | Deploy que atende pelo domínio de produção do projeto |

## Abrir no VS Code depois

Use `git clone <URL>` na primeira vez ou `git pull` numa cópia existente. Faça commit das mudanças locais antes de sincronizar. Abra a pasta do projeto e rode `npm ci` e `npm run dev`.

Continue a partir de [ROADMAP.md](ROADMAP.md) e [PROGRESSO.md](PROGRESSO.md).
