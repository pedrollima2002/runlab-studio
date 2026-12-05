import { Activity, ArrowUpRight, ChartNoAxesCombined, Image, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Sticker } from './preview'
import { templates } from './demo'

export function Home() {
  return <>
    <section className="hero">
      <div>
        <span className="eyebrow"><Activity size={17} aria-hidden="true" /> Estúdio e análise de corrida</span>
        <h1>Sua corrida.<br /><em>Seu ritmo.</em></h1>
        <p>Crie artes com suas métricas e acompanhe o que mudou de uma corrida para a próxima.</p>
        <div className="hero-actions">
          <Link className="button primary" to="/estudio"><Image size={18} aria-hidden="true" />Criar figurinha<ArrowUpRight size={16} aria-hidden="true" /></Link>
          <Link className="button primary" to="/analises"><ChartNoAxesCombined size={18} aria-hidden="true" />Analisar corrida<ArrowUpRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
      <div className="hero-visual panel">
        <div className="preview-heading"><h2>Modelos de figurinha</h2><span>Exemplos</span></div>
        <div className="home-models">{templates.map((template) => <figure key={template}><Sticker template={template} /><figcaption>{template}</figcaption></figure>)}</div>
      </div>
    </section>
    <section className="access panel"><ShieldCheck aria-hidden="true" /><div><h2>Acesso sem conta</h2><p>Explore o Estúdio e as Análises como visitante. Use uma conta opcional para salvar atividades e acompanhar o histórico.</p></div></section>
  </>
}

export function NotFound() {
  return <section className="panel content-panel empty login"><span className="eyebrow">Erro 404</span><h1>Página não encontrada</h1><Link className="button primary" to="/">Voltar ao início</Link></section>
}
