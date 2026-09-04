import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import { dbService } from './dbService.js';
import { createHash } from 'node:crypto';
import { getCloudflareAi } from '../db.js';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.6-flash';

const generateWithGemini = async (apiKey, prompt, { json = false } = {}) => {
  if (apiKey === 'cloudflare-workers-ai' && getCloudflareAi()) {
    const result = await getCloudflareAi().run('@cf/meta/llama-3.1-8b-instruct-fast', {
      messages: [
        { role: 'system', content: `Você é um especialista brasileiro em prospecção B2B local. Seja preciso, não invente dados e ${json ? 'responda somente JSON válido.' : 'responda em português do Brasil.'}` },
        { role: 'user', content: prompt },
      ],
      max_tokens: 3000,
      temperature: 0.35,
    });
    const content = result?.response ?? result;
    return typeof content === 'string' ? content : JSON.stringify(content ?? '');
  }
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    store: false,
    response_format: json ? { type: 'text', mime_type: 'application/json' } : undefined,
  });
  return response.output_text || '';
};

const parseAiJson = (value) => {
  if (value && typeof value === 'object') return value;
  const text = String(value || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(text); } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1));
    throw new Error('A IA retornou uma resposta em formato inválido.');
  }
};

const aiProvider = (apiKey) => apiKey === 'cloudflare-workers-ai' ? 'cloudflare-ai' : 'gemini';

// Fallback Portuguese generator if no API key is provided
function generateLocalFallbackReport(lead, websiteAnalysis, socialAnalysis) {
  const issues = [...(websiteAnalysis.issues || []), ...(socialAnalysis.issues || [])];
  const companySize = lead.reviews_count > 150 || lead.followers > 5000 
    ? 'Grande / Alta Relevância Local' 
    : (lead.reviews_count > 30 || lead.followers > 1000 ? 'Média' : 'Pequena / Microempresa');

  // Determine potential services to sell
  const services = [];
  if (lead.has_website === 0) {
    services.push('Desenvolvimento de Website / Landing Page responsiva');
  } else {
    if (websiteAnalysis.mobileScore < 60) services.push('Redesenho de site focado em Mobile');
    if (websiteAnalysis.speedScore < 60) services.push('Otimização de velocidade de carregamento (Web Performance)');
    if (!websiteAnalysis.hasGoogleAnalytics || !websiteAnalysis.hasFacebookPixel) services.push('Configuração de Pixel Meta, Google Analytics e Tráfego Pago');
    if (websiteAnalysis.brokenLinksCount > 0) services.push('Redesign e Manutenção de Site');
  }
  if (socialAnalysis.instagramStatus?.includes('Sem Instagram') || socialAnalysis.postFrequency?.includes('Inativa')) {
    services.push('Gestão de Redes Sociais');
  }
  if (!socialAnalysis.hasWhatsappLink || lead.whatsapp) {
    services.push('Automação de WhatsApp (Chatbot inteligente)');
  }

  // Answer diagnostic questions
  const q1 = lead.has_website === 1 ? 'Sim. Site oficial configurado.' : 'Não. A empresa não possui site próprio.';
  const q2 = lead.has_website === 1 && websiteAnalysis.yearsSinceUpdate < 2 ? 'Sim. Visual moderno e atualizado.' : (lead.has_website === 1 ? 'Não. Layout antigo/desatualizado.' : 'Não aplicável (sem site).');
  const q3 = lead.has_website === 1 && websiteAnalysis.mobileScore >= 60 ? 'Sim. Adaptado para celulares.' : (lead.has_website === 1 ? 'Não. Problemas de responsividade.' : 'Não aplicável (sem site).');
  const q4 = lead.has_website === 1 && websiteAnalysis.seoScore >= 60 ? 'Sim. Tags SEO básicas presentes.' : (lead.has_website === 1 ? 'Não. SEO fraco ou ausente.' : 'Não aplicável (sem site).');
  const q5 = lead.has_website === 1 && websiteAnalysis.speedScore >= 60 ? 'Sim. Carrega em menos de 2s.' : (lead.has_website === 1 ? 'Não. Carregamento lento.' : 'Não aplicável (sem site).');
  const q6 = lead.has_website === 1 && websiteAnalysis.layoutQuality === 'Profissional' ? 'Sim. Layout elegante.' : (lead.has_website === 1 ? 'Não. Visual genérico ou descuidado.' : 'Não aplicável.');
  const q7 = lead.has_website === 0 ? 'Altíssimo. Sem presença web oficial.' : (websiteAnalysis.speedScore < 60 || websiteAnalysis.mobileScore < 50 ? 'Alto. Site atual apresenta falhas graves.' : 'Baixo. Site atual é bom.');
  const q8 = lead.category?.toLowerCase().includes('loja') || lead.category?.toLowerCase().includes('commerce') || lead.segment?.toLowerCase().includes('loja') ? 'Sim ou necessita' : 'Não identificado.';
  const q9 = lead.has_website === 0 || websiteAnalysis.layoutQuality !== 'Profissional' ? 'Sim. Requer nova identidade ou manual de marca.' : 'Não. Aparência adequada.';
  const q10 = socialAnalysis.postFrequency === 'Inativa / Parada' ? 'Sim. Sem atualizações nos últimos 30 dias.' : 'Não. Frequência regular.';
  const q11 = !socialAnalysis.hasWhatsappLink || !websiteAnalysis.hasContactForm ? 'Sim. Oportunidade de automatizar captação.' : 'Baixa. Já possui fluxos básicos.';
  const q12 = !socialAnalysis.hasWhatsappLink ? 'Sim. Chatbot aumentaria conversão na bio.' : 'Pode ser otimizado.';
  const q13 = lead.has_website === 0 ? 'Sim. Landing page focada em vendas é ideal.' : 'Não necessário.';
  const q14 = lead.reviews_count > 10 ? 'Sim. Alta oportunidade para Google Ads Local.' : 'Moderada.';
  const q15 = socialAnalysis.postFrequency !== 'Inativa' ? 'Sim. Meta Ads geraria tráfego qualificado.' : 'Baixa.';
  const q16 = lead.has_website === 1 && (websiteAnalysis.speedScore < 60 || websiteAnalysis.mobileScore < 60) ? 'Sim. Redesign técnico e visual recomendado.' : 'Não.';

  const aiReport = `### 📋 Relatório de Oportunidade - ${lead.name}
- **Nota Geral de Presença Digital:** ${lead.has_website === 0 ? '0/100' : `${Math.round(websiteAnalysis.speedScore * 0.4 + websiteAnalysis.seoScore * 0.6)}/100`}
- **Prioridade de Abordagem:** ${lead.opportunity_score >= 80 ? '🔴 PRIORIDADE ALTA' : (lead.opportunity_score >= 50 ? '🟡 PRIORIDADE MÉDIA' : '🟢 PRIORIDADE BAIXA')}
- **Chance de Conversão:** ${lead.opportunity_score >= 80 ? '85%' : (lead.opportunity_score >= 50 ? '55%' : '25%')}
- **Serviços Recomendados:**
${services.map(s => `- ${s}`).join('\n')}

#### 🔍 Diagnóstico de Presença Digital (Perguntas Decisivas)
1. **Essa empresa possui site?** ${q1}
2. **O site é moderno?** ${q2}
3. **É responsivo?** ${q3}
4. **Tem SEO?** ${q4}
5. **Está rápido?** ${q5}
6. **Tem aparência profissional?** ${q6}
7. **Existe potencial para vender um novo site?** ${q7}
8. **Possui e-commerce?** ${q8}
9. **Tem identidade visual ruim?** ${q9}
10. **As redes sociais estão abandonadas?** ${q10}
11. **Existe oportunidade para automações?** ${q11}
12. **Existe oportunidade para chatbot?** ${q12}
13. **Existe oportunidade para landing page?** ${q13}
14. **Existe oportunidade para Google Ads?** ${q14}
15. **Existe oportunidade para Meta Ads?** ${q15}
16. **Existe oportunidade para redesign?** ${q16}

#### 👍 Pontos Positivos
- Relevância local em ${lead.city}/${lead.state} com porte: ${companySize}.
${lead.rating ? `- Aceitação física consolidada com nota ${lead.rating}★ no Google Maps (${lead.reviews_count} avaliações).` : ''}

#### 👎 Pontos Negativos
${issues.map(iss => `- ${iss}`).join('\n') || '- Nenhuma falha crítica detectada.'}

#### 📈 Análise de Oportunidades & Abordagem Comercial
A empresa **${lead.name}** demonstra excelente aceitação física no mercado local de **${lead.city}**. Contudo, possui deficiências severas na sua estrutura online. A abordagem comercial deve se concentrar em contornar objeções mostrando como um site profissional de alta performance e automações de conversão de WhatsApp fecharão mais vendas e economizarão tempo operacional.`;

  const namePlaceholder = lead.name;
  const firstMessage = `Olá! Vi o trabalho da ${namePlaceholder} em ${lead.city} e vi que têm ótimas avaliações no Google (${lead.rating}★). Notei que não possuem um site otimizado para mobile. Hoje, isso faz com que clientes da região fechem com concorrentes. Nós criamos sites profissionais integrados com agendamento automático. Quer receber um diagnóstico gratuito por WhatsApp?`;

  const prospectingMessages = {
    whatsapp: {
      firstContact: `Olá! Notei que a ${namePlaceholder} em ${lead.city} tem excelentes avaliações no Google (${lead.rating}★), mas não possui um site próprio. Hoje, isso faz com que clientes locais fechem com concorrentes que possuem site. Podemos falar 5 minutinhos para eu te mostrar como capturar esses clientes?`,
      secondContact: `Oi! Passando apenas para saber se conseguiu ler a mensagem anterior sobre a presença digital da ${namePlaceholder}. Preparei um diagnóstico visual rápido de como ficaria o layout do seu novo site. Posso te enviar por aqui?`,
      followUp: `Olá, tudo bem? Sei que a rotina na ${namePlaceholder} é corrida! Apenas para te lembrar que empresas em ${lead.city} que implementaram nosso sistema de Landing Page com Chatbot no WhatsApp viram um aumento de até 40% no agendamento. Podemos marcar um bate-papo rápido esta semana?`,
      lastAttempt: `Olá, para não tomar muito seu tempo, esse será meu último contato. Se em algum momento quiser estruturar o site ou configure automações para a ${namePlaceholder}, basta me chamar. Sucesso nos negócios!`
    },
    email: {
      firstContact: `Assunto: Oportunidades de Presença Digital para a ${namePlaceholder}\n\nOlá,\n\nConheci o trabalho da ${namePlaceholder} em ${lead.city} e vi que vocês têm uma excelente avaliação de ${lead.rating} estrelas no Google Maps.\n\nNo entanto, notei que vocês ainda não possuem um site institucional ou Landing Page. No cenário atual, a ausência de um site próprio faz com que clientes locais que buscam por "${lead.segment}" acabem comprando de concorrentes.\n\nNós desenvolvemos sites modernos, ultra-rápidos e integrados com chatbots no WhatsApp para automatizar os agendamentos.\n\nGostaria de receber um diagnóstico de presença digital gratuito da ${namePlaceholder}?\n\nAtenciosamente,\nAgência de Prospecção Digital`,
      secondContact: `Assunto: Diagnóstico gratuito para a ${namePlaceholder}\n\nOlá,\n\nEstou acompanhando meu e-mail anterior sobre a presença digital da ${namePlaceholder} em ${lead.city}.\n\nSeparei alguns minutos para desenhar um rascunho de como seria um site moderno focado em conversão para o seu negócio. Tem interesse em dar uma olhada?\n\nAbraços.`,
      followUp: `Assunto: Como a ${namePlaceholder} pode atrair mais clientes em ${lead.city}\n\nOlá,\n\nEspero que esteja tendo uma excelente semana.\n\nAlém da falta de site, analisamos os concorrentes do segmento de "${lead.segment}" na sua região e notamos uma oportunidade excelente para vocês se destacarem utilizando anúncios locais no Google e Meta.\n\nPodemos agendar uma chamada rápida de 10 minutos para conversarmos sobre essas melhorias?\n\nLink de agendamento: [Seu Link]`,
      lastAttempt: `Assunto: Última tentativa de contato - ${namePlaceholder}\n\nOlá,\n\nComo não tive retorno, imagino que o momento esteja corrido por aí. Para não lotar sua caixa de entrada, esta será minha última mensagem.\n\nSe no futuro decidir estruturar o site, redes sociais ou automações para a ${namePlaceholder}, conte conosco.\n\nDesejo muito sucesso aos seus negócios!`
    },
    instagram: {
      firstContact: `Olá! Parabéns pelo trabalho na ${namePlaceholder} 👏. Notei que vocês têm ótimas avaliações em ${lead.city}, mas não possuem link direto para site ou WhatsApp na bio. Isso dificulta que novos clientes entrem em contato direto por aqui. Quer receber uma dica de como estruturar isso de forma gratuita?`,
      secondContact: `Oi! Conseguiram ver o direct anterior sobre o link de contato na bio? É uma alteração simples que aumenta muito os agendamentos! Se quiser, posso mandar um exemplo de fluxo de atendimento.`,
      followUp: `Olá! Passando para saber se teriam interesse em criar uma Landing Page moderna para a ${namePlaceholder}. Nosso design se adapta ao celular e transforma seguidores do Instagram em clientes reais. Podemos conversar?`,
      lastAttempt: `Olá! Deixo as portas abertas caso queiram estruturar a presença digital e automatizar o atendimento da ${namePlaceholder} no futuro. Desejo muito sucesso!`
    },
    linkedin: {
      firstContact: `Olá! Acompanho o crescimento de empresas no segmento de ${lead.segment} em ${lead.city}. Gostaria de me conectar e compartilhar um breve estudo de caso que fizemos sobre o impacto de websites corporativos e automações comerciais no setor.`,
      secondContact: `Olá! Passando apenas para complementar nossa mensagem anterior. Identificamos algumas oportunidades técnicas na presença digital da ${lead.name} que poderiam expandir seus resultados na região. Tem interesse em dar uma olhada rápida?`,
      followUp: `Olá, tudo bem? Vi que vocês têm excelente aceitação física no Maps. A criação de um funil digital corporativo estruturado para a ${lead.name} ajudaria a escalar as conversões. Podemos agendar uma conversa rápida de 10 minutos na próxima semana?`,
      lastAttempt: `Olá! Deixo nosso contato corporativo aberto caso queiram reestruturar a presença digital e funil comercial da ${lead.name} no futuro. Muito sucesso!`
    }
  };

  return { aiReport, firstMessage, prospectingMessages };
}

// Fetch API Key helper
async function getApiKey(type) {
  try {
    return await dbService.settings.getSettingByKey(`${type}_api_key`);
  } catch (err) {
    return '';
  }
}

export const generateAiReport = async (lead, websiteAnalysis, socialAnalysis) => {
  const geminiKey = await getApiKey('gemini');
  const openaiKey = await getApiKey('openai');

  // Query CRM conversion statistics dynamically for system historical knowledge learning
  let stats = { totalLeads: 0, closed: 0, segmentsRank: [] };
  try {
    stats = await dbService.leads.getStats();
  } catch (err) {
    console.error('Error fetching stats for AI context:', err.message);
  }

  // Calculate company size locally
  const companySize = lead.reviews_count > 150 || lead.followers > 5000 
    ? 'Grande / Alta Relevância Local' 
    : (lead.reviews_count > 30 || lead.followers > 1000 ? 'Média' : 'Pequena / Microempresa');

  const prompt = `Analise a empresa com base nos dados fornecidos, nas estatísticas históricas do sistema e nas regras de negócio, gerando um diagnóstico de presença digital profissional em formato Markdown e uma régua completa de prospecção multicanais.

  REGRA DE CONFIABILIDADE: nunca invente e-mail, Instagram, seguidores, desempenho, atividade social ou qualquer dado ausente. Identifique claramente o que foi verificado, o que é uma inferência e o que ainda precisa ser validado.
  
  Dados da Empresa:
  - Nome: ${lead.name}
  - Segmento: ${lead.segment}
  - Categoria: ${lead.category || 'Não definida'}
  - Cidade/Estado: ${lead.city}/${lead.state}
  - Nota Google Maps: ${lead.rating} (${lead.reviews_count} avaliações)
  - Porte da Empresa (calculado): ${companySize}
  - Tem Site: ${lead.has_website === 1 ? 'Sim' : 'Não'}
  - URL do Site: ${lead.website || 'Nenhum'}
  - Seguidores Instagram: ${lead.followers || 'Desconhecido'}
  
  Dados de Vendas e CRM Atuais:
  - Status no CRM: ${lead.status || 'Novo Lead'}
  - Responsável Comercial: ${lead.owner || 'Não designado'}
  - Notas de CRM: ${lead.notes || 'Nenhuma'}
  - Histórico de contatos prévios: ${JSON.stringify(lead.history || [])}
  
  Conhecimento e Histórico de Conversões do Sistema:
  - Total de Leads capturados: ${stats.totalLeads}
  - Clientes convertidos/fechados: ${stats.closed}
  - Segmentos mais quentes históricos: ${stats.segmentsRank.map(s => `${s.segment} (${s.count} leads)`).join(', ') || 'Nenhum ainda'}
  
  Análise Técnica de Website:
  ${JSON.stringify(websiteAnalysis, null, 2)}
  
  Análise de Redes Sociais:
  ${JSON.stringify(socialAnalysis, null, 2)}
  
  Regras de Negócio e Diretrizes de Venda do Sistema:
  1. Se a empresa não tem site, o foco principal é a venda de Landing Page ou Site Institucional com chatbot de WhatsApp.
  2. Se o site é lento (speedScore < 60), o foco é otimização de velocidade ou redesenho (redesign).
  3. Se o site não é responsivo (mobileScore < 50), enfatizar a perda de clientes mobile.
  4. Se o Instagram está desatualizado ou com poucos seguidores, sugerir gestão de redes sociais e design de posts.
  5. Se falta link de WhatsApp na bio ou no site, propor automação de chatbot.
  6. Se a nota do Maps é boa (> 4.0), usar isso como gancho positivo.
  
  Você deve responder com um JSON exatamente neste formato (com as mensagens altamente personalizadas para esta empresa específica, citando seus dados reais técnicos e do Maps, sem repetir textos de outras mensagens e sendo extremamente persuasivo e amigável):
  {
    "aiReport": "O relatório em Markdown contendo:\\n### 📋 Relatório de Oportunidade - [Nome]\\n- **Nota Geral de Presença Digital:** [0 a 100]/100\\n- **Prioridade de Abordagem:** [Alta/Média/Baixa]\\n- **Chance de Conversão:** [0% a 100%]\\n- **Serviços Recomendados:** [como novo site, tráfego pago, chatbot, etc.]\\n\\n#### 🔍 Diagnóstico de Presença Digital (Perguntas Decisivas)\\n(Insira respostas em formato de texto descritivo respondendo exatamente às 16 perguntas abaixo baseadas nos dados fornecidos):\\n1. **Essa empresa possui site?**\\n2. **O site é moderno?**\\n3. **É responsivo?**\\n4. **Tem SEO?**\\n5. **Está rápido?**\\n6. **Tem aparência profissional?**\\n7. **Existe potencial para vender um novo site?**\\n8. **Possui e-commerce?**\\n9. **Tem identidade visual ruim?**\\n10. **As redes sociais estão abandonadas?**\\n11. **Existe oportunidade para automações?**\\n12. **Existe oportunidade para chatbot?**\\n13. **Existe oportunidade para landing page?**\\n14. **Existe oportunidade para Google Ads?**\\n15. **Existe oportunidade para Meta Ads?**\\n16. **Existe oportunidade para redesign?\\n\\n#### 👍 Pontos Positivos\\n- [Pontos positivos]\\n\\n#### 👎 Pontos Negativos\\n- [Pontos negativos]\\n\\n#### 📈 Análise de Oportunidades & Abordagem Comercial\\n- [Abordagem estratégica comercial com base na cidade, segmento e histórico]",
    "firstMessage": "A primeira mensagem de contato sugerida em português (geralmente WhatsApp).",
    "prospectingMessages": {
      "whatsapp": {
        "firstContact": "Mensagem curta, amigável e direta de abordagem inicial no WhatsApp.",
        "secondContact": "Mensagem lembrando do primeiro contato e reforçando o valor do diagnóstico local.",
        "followUp": "Mensagem focando no potencial de atração de clientes da região para fechar uma chamada de 10 min.",
        "lastAttempt": "Mensagem de encerramento temporário deixando o contato aberto."
      },
      "email": {
        "firstContact": "E-mail completo de apresentação, destacando os pontos fracos do site/redes sociais de forma técnica e prestativa.",
        "secondContact": "E-mail de acompanhamento rápido perguntando se teve tempo de ler o diagnóstico.",
        "followUp": "E-mail de valor, compartilhando um insight rápido de tráfego/SEO local aplicável ao negócio.",
        "lastAttempt": "E-mail de encerramento da tentativa de contato, deixando portas abertas."
      },
      "instagram": {
        "firstContact": "Mensagem Direct curta, elogiando o trabalho da empresa e indicando uma oportunidade de bio/link ou postagens.",
        "secondContact": "Direct rápido de acompanhamento.",
        "followUp": "Direct propondo o envio do diagnóstico em PDF.",
        "lastAttempt": "Último contato via direct."
      },
      "linkedin": {
        "firstContact": "Mensagem profissional de apresentação corporativa no LinkedIn direcionada ao decisor.",
        "secondContact": "Mensagem de follow-up focando em benchmarking setorial e concorrentes.",
        "followUp": "Mensagem compartilhando valor ou insight técnico específico de conversão online.",
        "lastAttempt": "Mensagem de despedida deixando contato de negócios."
      }
    }
  }`;

  // 1. Try Gemini
  if (geminiKey && geminiKey.trim() !== '') {
    try {
      console.log('Utilizando Gemini para análise do lead...');
      const text = await generateWithGemini(geminiKey, prompt, { json: true });
      return JSON.parse(text);
    } catch (err) {
      console.error('Falha no Gemini, tentando fallback local:', err.message);
    }
  }

  // 2. Try OpenAI
  if (openaiKey && openaiKey.trim() !== '') {
    try {
      console.log('Utilizando OpenAI para análise do lead...');
      const openai = new OpenAI({ apiKey: openaiKey });
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' }
      });
      const text = response.choices[0].message.content;
      return JSON.parse(text);
    } catch (err) {
      console.error('Falha na OpenAI, tentando fallback local:', err.message);
    }
  }

  // 3. Fallback
  console.log('Sem chaves de API ativas. Usando gerador heurístico local para análise...');
  return generateLocalFallbackReport(lead, websiteAnalysis, socialAnalysis);
};

export const generateProposalText = async (lead, selectedServices) => {
  const geminiKey = await getApiKey('gemini');
  const openaiKey = await getApiKey('openai');

  const servicesText = selectedServices.map(s => `- ${s}`).join('\n');
  const prompt = `Crie uma proposta comercial e orçamento formal em português do Brasil para a empresa:
  - Nome: ${lead.name}
  - Segmento: ${lead.segment}
  - Cidade: ${lead.city}
  
  Serviços Selecionados:
  ${servicesText}
  
  A proposta deve incluir:
  1. Introdução / Diagnóstico do negócio.
  2. Escopo dos Serviços com detalhes de cada item selecionado.
  3. Cronograma estimado de entrega.
  4. Investimento e Condições de pagamento (defina valores de mercado plausíveis em Reais (R$) para os itens).
  5. Próximos passos para fechamento.
  
  Escreva em formato Markdown limpo e profissional.`;

  if (geminiKey && geminiKey.trim() !== '') {
    try {
      return await generateWithGemini(geminiKey, prompt);
    } catch (err) {
      console.error('Erro na geração da proposta pelo Gemini:', err.message);
    }
  }

  if (openaiKey && openaiKey.trim() !== '') {
    try {
      const openai = new OpenAI({ apiKey: openaiKey });
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }]
      });
      return response.choices[0].message.content;
    } catch (err) {
      console.error('Erro na geração da proposta pela OpenAI:', err.message);
    }
  }

  // Local fallback proposal generator
  const servicesList = selectedServices.map(s => {
    let desc = 'Serviço profissional personalizado.';
    let price = 'R$ 1.500,00';
    
    if (s.includes('Website') || s.includes('Landing Page')) {
      desc = 'Criação de site responsivo moderno com até 5 páginas, otimizado para SEO local e velocidade, incluindo integrações com formulários de contato.';
      price = 'R$ 2.200,00';
    } else if (s.includes('E-commerce')) {
      desc = 'Loja virtual com cadastro de até 50 produtos, meios de pagamento (Pix/Cartão) e frete (Correios/Melhor Envio) configurados.';
      price = 'R$ 4.500,00';
    } else if (s.includes('Automação de WhatsApp') || s.includes('Chatbots')) {
      desc = 'Configuração de fluxo conversacional inteligente para atendimento automático, agendamento de reuniões e qualificação de leads 24h.';
      price = 'R$ 1.800,00';
    } else if (s.includes('Identidade Visual') || s.includes('Design')) {
      desc = 'Desenvolvimento de logotipo profissional, paleta de cores, tipografia institucional e 5 templates editáveis para postagens.';
      price = 'R$ 1.200,00';
    } else if (s.includes('SEO') || s.includes('Tráfego')) {
      desc = 'Otimização completa do Google Meu Negócio e SEO On-Page do site para aparecer na primeira página das buscas locais.';
      price = 'R$ 900,00/mês';
    } else if (s.includes('Integrações')) {
      desc = 'Conexão entre WhatsApp, Notion, Google Sheets e CRM de vendas para sincronizar contatos e dados automaticamente.';
      price = 'R$ 1.000,00';
    }

    return `### ⚙️ ${s}
- **Descrição:** ${desc}
- **Investimento:** ${price}`;
  }).join('\n\n');

  const totalValue = selectedServices.reduce((acc, curr) => {
    if (curr.includes('Website') || curr.includes('Landing Page')) return acc + 2200;
    if (curr.includes('E-commerce')) return acc + 4500;
    if (curr.includes('WhatsApp') || curr.includes('Chatbots')) return acc + 1800;
    if (curr.includes('Identidade Visual') || curr.includes('Design')) return acc + 1200;
    if (curr.includes('SEO')) return acc + 900;
    if (curr.includes('Integrações')) return acc + 1000;
    return acc + 1500;
  }, 0);

  return `# PROPOSTA COMERCIAL DE PRESTAÇÃO DE SERVIÇOS DIGITAIS
**Cliente:** ${lead.name}
**Data:** ${new Date().toLocaleDateString('pt-BR')}

---

## 🎯 1. Objetivo e Diagnóstico Comercial
Identificamos excelentes oportunidades para alavancar a atração de clientes da **${lead.name}** em **${lead.city}/${lead.state}**. Atualmente, com a otimização dos canais digitais e automação dos processos, estimamos um aumento significativo no volume de leads diários qualificados.

---

## 🛠️ 2. Escopo dos Serviços e Valores

${servicesList}

---

## 📅 3. Cronograma e Entregas
O projeto será desenvolvido em etapas estruturadas:
- **Etapa 1 (Semana 1):** Briefing de design, coleta de materiais e definição da identidade visual/layout.
- **Etapa 2 (Semana 2 a 3):** Desenvolvimento técnico e programação dos fluxos de automação.
- **Etapa 3 (Semana 4):** Homologação, treinamento de uso e publicação/lançamento oficial.

---

## 💰 4. Resumo do Investimento e Pagamento
- **Investimento Total:** R$ ${totalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
- **Forma de Pagamento:** 
  - Option A: 50% de entrada e 50% na entrega.
  - Option B: Parcelamento em até 3x sem juros no cartão de crédito.
  - Option C: Desconto de 10% para pagamento à vista no Pix.

---

## 🚀 5. Próximos Passos
Para dar início ao projeto, basta entrar em contato clicando no botão abaixo ou respondendo a este e-mail. Elaboraremos o contrato digital e daremos início ao briefing técnico na mesma semana!
`;
};

export const chatWithLeadAi = async (lead, userMessage, history = []) => {
  const geminiKey = await getApiKey('gemini');
  const openaiKey = await getApiKey('openai');
  const settings = await dbService.settings.getSettings();

  const systemInstructions = `Você é o copiloto comercial especialista em prospecção B2B local do LeadMap.
  Agência: serviços ${settings.agency_services || 'digitais'}; oferta principal: ${settings.agency_offer || 'diagnóstico consultivo'}; tom: ${settings.outreach_tone || 'humano e direto'}.
  Empresa analisada: ${JSON.stringify(compactLead(lead))}.
  Sua missão é reduzir o trabalho do vendedor: identificar o melhor gancho verificável, sugerir o serviço mais aderente, escolher o canal existente, preparar mensagem natural e indicar uma única próxima ação.
  Trate a conversa como um funil: descoberta → permissão → diagnóstico → reunião → proposta → acompanhamento. Não tente fechar tudo na primeira mensagem.
  Regras: português do Brasil; não inventar contatos, preços, métricas, dores, atividade social, nome do dono ou resultados; ausência de dado significa “não verificado”; separar fato de hipótese; evitar promessas e frases genéricas; não repetir contatos já feitos no histórico; respeitar pedido de não contato.
  Ao criar mensagem, entregue texto pronto, curto, específico e adequado ao canal. Ao sugerir estratégia, use: Evidência observável, Hipótese a validar, Serviço aderente, Melhor canal, Abordagem e Próxima ação.`;

  const messagesList = [
    { role: 'system', content: systemInstructions },
    ...history.map(h => ({ role: h.sender === 'user' ? 'user' : 'assistant', content: h.text })),
    { role: 'user', content: userMessage }
  ];

  if (geminiKey && geminiKey.trim() !== '') {
    try {
      const combinedPrompt = `${systemInstructions}\n\nHistórico:\n${history.map(h => `${h.sender}: ${h.text}`).join('\n')}\n\nUser: ${userMessage}`;
      return await generateWithGemini(geminiKey, combinedPrompt);
    } catch (err) {
      console.error('Gemini chat error, falling back:', err.message);
    }
  }

  if (openaiKey && openaiKey.trim() !== '') {
    try {
      const openai = new OpenAI({ apiKey: openaiKey });
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: messagesList
      });
      return response.choices[0].message.content;
    } catch (err) {
      console.error('OpenAI chat error, falling back:', err.message);
    }
  }

  // Fallback chat responses
  const msgLower = userMessage.toLowerCase();
  if (msgLower.includes('orçamento') || msgLower.includes('preço') || msgLower.includes('custo')) {
    return `Ainda não há preço aprovado nos dados da **${lead.name}**. Antes de cotar, valide escopo, prazo e objetivo. Posso montar três opções — essencial, recomendada e completa — sem inventar valores, para você preencher com sua tabela comercial.`;
  }
  if (msgLower.includes('whatsapp') || msgLower.includes('mensagem')) {
    const evidence = lead.rating ? `a avaliação ${lead.rating} no Google` : `a presença local da empresa`;
    return `Olá! Encontrei a ${lead.name} ao pesquisar empresas de ${lead.segment || lead.category || 'serviços locais'} em ${lead.city || 'sua região'} e chamou atenção ${evidence}. Trabalho com ${settings.agency_services || 'estratégia digital'} e identifiquei uma ideia que pode ser útil. Posso te enviar um diagnóstico curto, sem compromisso?`;
  }

  return `Entendi sua solicitação sobre a empresa **${lead.name}**. Posso te ajudar a redigir mensagens, criar escopos específicos de serviço ou tirar dúvidas para preparar a reunião comercial. Como deseja prosseguir?`;
};

const compactLead = (lead) => ({
  id: String(lead.id),
  name: lead.name,
  segment: lead.segment || lead.category || 'Não informado',
  city: lead.city || 'Não informada',
  rating: lead.rating || null,
  reviews: lead.reviews_count || 0,
  opportunityScore: lead.opportunity_score || 0,
  hasWebsite: Boolean(lead.website || lead.has_website),
  website: lead.website || null,
  instagram: lead.instagram || null,
  facebook: lead.facebook || null,
  email: lead.email || null,
  whatsapp: lead.whatsapp || lead.phone || null,
  status: lead.status || 'Novo Lead',
  lastContact: lead.last_contact_date || null,
  previousInteractions: Array.isArray(lead.history) ? lead.history.slice(-3) : [],
  qualification: lead.website_analysis?.qualification || lead.social_analysis?.qualification || null,
});

const localPrioritization = (leads) => {
  const recommendations = leads.map((lead) => {
    const contactable = Boolean(lead.whatsapp || lead.phone || lead.email || lead.instagram);
    const score = Math.min(100, Math.max(0, Number(lead.opportunity_score || 0) + (contactable ? 8 : -8)));
    return {
      leadId: String(lead.id),
      score,
      reason: `${lead.opportunity_score || 0}/100 de oportunidade${contactable ? ' e contato público disponível' : ', mas ainda sem canal direto verificado'}.`,
      approach: contactable ? 'Validar o canal e iniciar uma abordagem curta baseada em um problema comprovado.' : 'Localizar e validar um canal oficial antes de preparar a abordagem.',
    };
  }).sort((a, b) => b.score - a.score);
  return { summary: 'Priorização heurística baseada na oportunidade calculada e na disponibilidade de contato verificado.', recommendations, provider: 'local' };
};

export const prioritizeLeadsWithAi = async (leads, objective = '') => {
  const geminiKey = await getApiKey('gemini');
  if (!geminiKey) return localPrioritization(leads);

  const prompt = `Você é um analista de prospecção B2B local. Ordene os leads para o objetivo comercial informado.

Objetivo: ${String(objective || 'Encontrar os contatos com melhor equilíbrio entre necessidade, facilidade de contato e chance de resposta').slice(0, 500)}
Leads: ${JSON.stringify(leads.map(compactLead))}

Regras obrigatórias:
- Use somente os dados fornecidos. Nunca invente Instagram, e-mail, seguidores, atividade, faturamento ou intenção de compra.
- Um campo ausente é "não verificado", não uma fraqueza comprovada.
- Aponte o motivo de forma curta e prática.
- Equilibre cinco sinais: aderência aos serviços, necessidade observável, reputação, canal verificável e estágio do CRM.
- Não confunda empresa pequena, falta de Instagram ou dado ausente com vulnerabilidade.
- Recomende uma próxima ação específica e diferente para cada lead; se já houve contato, use o histórico para não repetir a primeira abordagem.
- Dê preferência a uma conversa útil e consentida, não a volume de mensagens.
- Retorne todos os IDs recebidos, sem duplicar.
- Responda apenas JSON no formato:
{"summary":"resumo curto","recommendations":[{"leadId":"id","score":0,"reason":"motivo","approach":"próxima ação"}]}`;

  try {
    const text = await generateWithGemini(geminiKey, prompt, { json: true });
    const parsed = parseAiJson(text);
    const allowed = new Set(leads.map((lead) => String(lead.id)));
    const recommendations = (parsed.recommendations || [])
      .filter((item) => allowed.has(String(item.leadId)))
      .map((item) => ({
        leadId: String(item.leadId),
        score: Math.min(100, Math.max(0, Number(item.score) || 0)),
        reason: String(item.reason || '').slice(0, 500),
        approach: String(item.approach || '').slice(0, 500),
      }))
      .sort((a, b) => b.score - a.score);
    if (!recommendations.length) throw new Error('A IA não retornou leads válidos.');
    return { summary: String(parsed.summary || '').slice(0, 1000), recommendations, provider: aiProvider(geminiKey) };
  } catch (error) {
    console.error('[Gemini Prioritization Error]:', error.message);
    return localPrioritization(leads);
  }
};

const SEARCH_NEEDS = new Set(['social_media', 'content', 'website', 'whatsapp', 'traffic']);
const SEARCH_SORTS = new Set(['vulnerable', 'easiest', 'hardest', 'reputation']);
const textValue = (value, fallback = '', max = 100) => String(value || fallback).trim().slice(0, max);
const numberValue = (value, fallback, min, max) => Math.min(Math.max(Number(value) || fallback, min), max);

const mostUsefulSearch = (history = []) => [...history].sort((a, b) => {
  const quality = (item) => {
    const requested = Math.max(Number(item.requested) || 1, 1);
    const recency = Math.max(0, 30 - ((Date.now() - new Date(item.createdAt || 0).getTime()) / 86400000));
    return (Number(item.found) || 0) / requested * 100 + recency;
  };
  return quality(b) - quality(a);
})[0];

export const sanitizeSearchRecommendation = (candidate = {}, history = [], current = {}) => {
  const learned = mostUsefulSearch(history) || {};
  const needs = Array.isArray(candidate.needs) ? candidate.needs.filter((need) => SEARCH_NEEDS.has(need)) : [];
  return {
    query: textValue(candidate.query, current.query || learned.query || 'clínicas odontológicas'),
    city: textValue(candidate.city, current.city || learned.city || 'São Paulo'),
    region: textValue(candidate.region, current.region || learned.region || ''),
    radius: numberValue(candidate.radius, Number(current.radius || learned.radius) || 15, 1, 50),
    needs: [...new Set(needs.length ? needs : (current.needs || learned.needs || ['social_media']).filter((need) => SEARCH_NEEDS.has(need)))].slice(0, 5),
    minReviews: numberValue(candidate.minReviews, Number(current.minReviews ?? learned.minReviews) || 10, 0, 100000),
    maxRating: candidate.maxRating === null || candidate.maxRating === '' ? undefined : (candidate.maxRating === undefined ? (current.maxRating || learned.maxRating || undefined) : numberValue(candidate.maxRating, 5, 0, 5)),
    onlyNoWebsite: candidate.onlyNoWebsite === undefined ? Boolean(current.onlyNoWebsite ?? learned.onlyNoWebsite) : Boolean(candidate.onlyNoWebsite),
    onlyNoInstagram: candidate.onlyNoInstagram === undefined ? Boolean(current.onlyNoInstagram ?? learned.onlyNoInstagram) : Boolean(candidate.onlyNoInstagram),
    excludeSaved: candidate.excludeSaved === undefined ? current.excludeSaved !== false : candidate.excludeSaved !== false,
    limit: Math.floor(numberValue(candidate.limit, Number(current.limit || learned.requested) || 20, 1, 100)),
    sortMode: SEARCH_SORTS.has(candidate.sortMode) ? candidate.sortMode : (SEARCH_SORTS.has(current.sortMode) ? current.sortMode : (learned.sortMode || 'vulnerable')),
  };
};

const localSearchRecommendation = (history, current) => {
  const criteria = sanitizeSearchRecommendation({}, history, current);
  const learned = mostUsefulSearch(history);
  const learning = learned
    ? `Usei como referência sua busca com melhor combinação de recência e aproveitamento: ${learned.query}, em ${learned.city}.`
    : 'Esta é a primeira recomendação; as próximas serão ajustadas pelo histórico de uso e aproveitamento.';
  return { criteria, explanation: 'Filtros escolhidos para equilibrar oportunidade comercial, volume e contatos ainda não capturados.', learning, provider: 'local' };
};

export const recommendSearchWithAi = async (history = [], current = {}) => {
  const safeHistory = (Array.isArray(history) ? history : []).slice(0, 20).map((item) => ({
    query: item.query, city: item.city, region: item.region || '', needs: item.needs || [], radius: item.radius,
    minReviews: item.minReviews, maxRating: item.maxRating, onlyNoWebsite: item.onlyNoWebsite,
    onlyNoInstagram: item.onlyNoInstagram, sortMode: item.sortMode, requested: item.requested,
    found: item.found, createdAt: item.createdAt,
  }));
  const fallback = localSearchRecommendation(safeHistory, current);
  const geminiKey = await getApiKey('gemini');
  if (!geminiKey) return fallback;

  const settings = await dbService.settings.getSettings();
  const prompt = `Você é o agente de pesquisa autônoma do LeadMap, especializado em prospecção B2B local.

Serviços vendidos: ${settings.agency_services || 'social media, conteúdo, sites, automação e tráfego pago'}
Oferta: ${settings.agency_offer || 'diagnóstico consultivo'}
Filtros preenchidos agora: ${JSON.stringify(current)}
Histórico das últimas buscas: ${JSON.stringify(safeHistory)}

Escolha UMA busca completa que tenha boa aderência aos serviços, volume local plausível e evite repetir contatos já capturados. Aprenda padrões do histórico, mas não fique preso a eles: priorize buscas com bom aproveitamento e varie bairro/nicho quando houver repetição. Preserve preferências explícitas preenchidas agora. Não invente fatos sobre empresas; isto é somente planejamento da consulta ao Google Places.

Valores permitidos:
- needs: social_media, content, website, whatsapp, traffic
- sortMode: vulnerable, easiest, hardest, reputation
- radius: 1 a 50; limit: 1 a 100

Responda apenas JSON:
{"criteria":{"query":"","city":"","region":"","radius":15,"needs":["social_media"],"minReviews":10,"maxRating":null,"onlyNoWebsite":false,"onlyNoInstagram":false,"excludeSaved":true,"limit":20,"sortMode":"vulnerable"},"explanation":"por que esta busca","learning":"o que aprendeu do histórico"}`;
  try {
    const parsed = parseAiJson(await generateWithGemini(geminiKey, prompt, { json: true }));
    return {
      criteria: sanitizeSearchRecommendation(parsed.criteria, safeHistory, current),
      explanation: textValue(parsed.explanation, fallback.explanation, 700),
      learning: textValue(parsed.learning, fallback.learning, 700),
      provider: aiProvider(geminiKey),
    };
  } catch (error) {
    console.error('[Gemini Search Recommendation Fallback]:', error.message);
    return fallback;
  }
};

const bestChannelFor = (lead) => lead.email ? 'email' : ((lead.whatsapp || lead.phone) ? 'whatsapp' : (lead.instagram ? 'instagram' : ''));
const recipientFor = (lead, channel) => channel === 'email' ? lead.email : (channel === 'instagram' ? (lead.instagram_link || lead.instagram) : (lead.whatsapp || lead.phone));

const localOutreachPlan = (leads, settings) => leads.map((lead) => {
  const channel = bestChannelFor(lead);
  const service = lead.website ? 'melhoria da jornada digital e conversão' : 'site ou landing page orientada a conversão';
  return {
    leadId: String(lead.id),
    channel,
    subject: channel === 'email' ? `Uma ideia para a ${lead.name}` : '',
    message: `Olá! Encontrei a ${lead.name} ao analisar empresas de ${lead.segment || lead.category || 'serviços locais'} em ${lead.city || 'sua região'}. ${lead.rating ? `A avaliação de ${lead.rating} no Google mostra uma reputação local muito boa. ` : ''}Percebi uma oportunidade em ${service} e preparei uma sugestão objetiva para vocês. Posso enviar?`,
    rationale: `Canal escolhido entre os contatos públicos disponíveis. A abordagem usa somente segmento, cidade, avaliação e presença digital verificáveis.`,
  };
}).filter((item) => item.channel);

export const createOutreachPlan = async (leads, objective = '') => {
  const settings = await dbService.settings.getSettings();
  const geminiKey = await getApiKey('gemini');
  const leadData = leads.map(compactLead);
  const prompt = `Você é o agente comercial do LeadMap. Prepare uma primeira abordagem consultiva para cada empresa.

Perfil da agência:
- Serviços: ${settings.agency_services || 'social media, edição, tráfego pago, sites e automação'}
- Oferta: ${settings.agency_offer || 'diagnóstico gratuito de presença digital'}
- Tom: ${settings.outreach_tone || 'humano, direto, respeitoso e sem pressão'}
- Objetivo desta rodada: ${String(objective || 'iniciar uma conversa e pedir permissão para apresentar um diagnóstico').slice(0, 500)}

Empresas: ${JSON.stringify(leadData)}

Regras obrigatórias:
- Use somente fatos presentes nos dados. Nunca invente nome do dono, e-mail, seguidores, problema, faturamento ou atividade social.
- Campo vazio significa não verificado.
- Escolha apenas um canal que realmente exista: email, whatsapp ou instagram.
- A primeira mensagem deve pedir permissão para continuar; não prometa resultado e não use pressão artificial.
- Personalize cada mensagem, mantendo entre 45 e 100 palavras.
- O gancho deve vir de uma evidência positiva ou oportunidade verificável, nunca de uma crítica agressiva.
- Leve em conta o status e as três últimas interações; não reinicie a conversa se já houve contato.
- Escolha um único serviço principal e uma próxima ação simples. Não liste todos os serviços da agência.
- Varie estrutura e vocabulário entre empresas para evitar mensagens com aparência automatizada.
- Retorne todos os leads que tenham algum canal disponível.
- Responda somente JSON: {"plans":[{"leadId":"id","channel":"email|whatsapp|instagram","subject":"assunto ou vazio","message":"mensagem","rationale":"motivo curto"}]}`;
  const promptHash = createHash('sha256').update(`${GEMINI_MODEL}:${prompt}`).digest('hex');
  const generationId = await dbService.outreach.createGeneration({ purpose: 'outreach_plan', promptHash, model: geminiKey ? GEMINI_MODEL : 'local-heuristic', leadIds: leads.map((lead) => String(lead.id)) });
  try {
    let plans;
    let provider = 'local';
    if (geminiKey) {
      try {
        const parsed = parseAiJson(await generateWithGemini(geminiKey, prompt, { json: true }));
        const byId = new Map(leads.map((lead) => [String(lead.id), lead]));
        plans = (parsed.plans || []).filter((plan) => {
          const lead = byId.get(String(plan.leadId));
          return lead && ['email', 'whatsapp', 'instagram'].includes(plan.channel) && recipientFor(lead, plan.channel);
        }).map((plan) => ({ leadId: String(plan.leadId), channel: plan.channel, subject: String(plan.subject || '').slice(0, 180), message: String(plan.message || '').slice(0, 3000), rationale: String(plan.rationale || '').slice(0, 500) }));
        if (!plans.length) throw new Error('A IA não retornou abordagens válidas.');
        provider = aiProvider(geminiKey);
      } catch (error) {
        console.error('[Gemini Outreach Fallback]:', error.message);
        plans = localOutreachPlan(leads, settings);
        provider = 'local-fallback';
      }
    } else {
      plans = localOutreachPlan(leads, settings);
    }
    const byId = new Map(leads.map((lead) => [String(lead.id), lead]));
    const messages = [];
    for (const plan of plans) {
      const lead = byId.get(plan.leadId);
      if (!lead) continue;
      messages.push(await dbService.outreach.createMessage({
        leadId: lead.id,
        generationId,
        channel: plan.channel,
        recipient: recipientFor(lead, plan.channel),
        subject: plan.subject,
        message: plan.message,
        provider,
        metadata: { rationale: plan.rationale, verifiedOnly: true },
      }));
    }
    await dbService.outreach.completeGeneration(generationId, { plans, messageIds: messages.map((item) => item.id) });
    return { generationId, provider, messages };
  } catch (error) {
    await dbService.outreach.failGeneration(generationId, error.message);
    throw error;
  }
};
