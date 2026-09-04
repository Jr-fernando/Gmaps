import { useEffect, useState } from 'react';
import { ArrowRight, Building2, Check, LockKeyhole, Mail, MapPinned, Sparkles, UserRound } from 'lucide-react';
import { authService } from '../services/api';

export default function LoginPage({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', workspaceCode: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const change = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (hash.get('type') !== 'recovery' || !hash.get('access_token')) return;
    setLoading(true);
    authService.exchangeRecovery(hash.get('access_token'), hash.get('refresh_token'))
      .then(() => { window.history.replaceState({}, '', window.location.pathname); setMode('reset'); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const submit = async (event) => {
    event.preventDefault(); setError(''); setNotice(''); setLoading(true);
    try {
      if (mode === 'forgot') {
        const result = await authService.forgotPassword(form.email);
        setNotice(result.message); return;
      }
      if (mode === 'reset') {
        await authService.updatePassword(form.password);
        setNotice('Senha atualizada. Você já pode entrar.'); setMode('login'); return;
      }
      const result = mode === 'signup'
        ? await authService.signup(form)
        : await authService.login(form.email, form.password);
      if (result.requiresEmailConfirmation) {
        setNotice('Conta criada. Confirme o link enviado ao seu e-mail e depois entre.');
        setMode('login');
      } else if (result.authenticated) onAuthenticated(result.user);
    } catch (err) { setError(err.message || 'Não foi possível continuar.'); }
    finally { setLoading(false); }
  };

  return <main className="login-page">
    <section className="login-showcase">
      <div className="login-brand"><span><MapPinned size={22} /></span><strong>LeadMap</strong></div>
      <span className="eyebrow"><Sparkles size={13} /> Prospecção local com inteligência</span>
      <h1>Encontre as empresas certas e transforme pesquisa em oportunidade.</h1>
      <p>Busque negócios por nicho e região, qualifique com IA e organize cada contato em um só lugar.</p>
      <ul>
        <li><Check size={15} /> Dados de cada conta isolados e protegidos</li>
        <li><Check size={15} /> Google Places, CRM, listas e exportação</li>
        <li><Check size={15} /> Mensagens assistidas com aprovação humana</li>
      </ul>
    </section>
    <form className="login-card" onSubmit={submit}>
      <div className="auth-tabs">
        <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>Entrar</button>
        <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); }}>Criar conta</button>
      </div>
      <div className="logo-icon"><Building2 size={20} /></div>
      <h2>{mode === 'signup' ? 'Comece seu workspace' : mode === 'forgot' ? 'Recuperar acesso' : mode === 'reset' ? 'Crie uma nova senha' : 'Bem-vindo de volta'}</h2>
      <p>{mode === 'signup' ? 'Crie sua conta gratuita para buscar e salvar leads.' : mode === 'forgot' ? 'Enviaremos as instruções para seu e-mail.' : mode === 'reset' ? 'Escolha uma senha segura para sua conta.' : 'Acesse seus leads, pesquisas e conversas.'}</p>
      {mode === 'signup' && <label><span><UserRound size={13} /> Seu nome</span><input type="text" autoComplete="name" value={form.name} onChange={change('name')} minLength="2" maxLength="80" required /></label>}
      {mode !== 'reset' && <label><span><Mail size={13} /> E-mail</span><input type="email" autoComplete="email" value={form.email} onChange={change('email')} required /></label>}
      {mode !== 'forgot' && <label><span><LockKeyhole size={13} /> {mode === 'reset' ? 'Nova senha' : 'Senha'}</span><input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={change('password')} minLength="8" maxLength="128" required /></label>}
      {mode === 'signup' && <details className="workspace-claim"><summary>Já administrava o LeadMap?</summary><label><span>Chave antiga do workspace</span><input type="password" value={form.workspaceCode} onChange={change('workspaceCode')} maxLength="512" /></label><small>Use apenas para recuperar os dados do workspace anterior.</small></details>}
      {error && <p className="login-error" role="alert">{error}</p>}
      {notice && <p className="login-notice" role="status">{notice}</p>}
      <button type="submit" className="btn-search" disabled={loading}>{loading ? 'Aguarde…' : mode === 'forgot' ? 'Enviar instruções' : mode === 'reset' ? 'Salvar nova senha' : mode === 'signup' ? 'Criar conta' : 'Entrar'} <ArrowRight size={16} /></button>
      {mode === 'login' && <button type="button" className="forgot-link" onClick={() => setMode('forgot')}>Esqueci minha senha</button>}
      {mode === 'forgot' && <button type="button" className="forgot-link" onClick={() => setMode('login')}>Voltar para o login</button>}
      <small className="auth-legal">Ao continuar, você concorda em usar dados e canais de contato com base legal e respeito à LGPD.</small>
    </form>
  </main>;
}
