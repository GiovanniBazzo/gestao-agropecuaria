import { useState, type FormEvent } from 'react';
import { api, ApiError, type Farm, type User } from '../api.ts';
import { BRAND, LogoMark } from '../components/Brand.tsx';

export function Login(props: { onLogin: (u: User, f: Farm[]) => void }) {
  const [modo, setModo] = useState<'entrar' | 'criar'>('entrar');
  const [form, setForm] = useState({ email: '', senha: '', nome: '', fazenda: '' });
  const [erro, setErro] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setBusy(true);
    try {
      const r = modo === 'entrar' ? await api.login(form.email, form.senha) : await api.register(form);
      props.onLogin(r.user, r.farms);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="entrada">
      <section className="entrada-marca">
        <div className="entrada-logo">
          <LogoMark size={132} tone="escuro" title={BRAND.nome} />
          <h1 className="marca-titulo">{BRAND.nome}</h1>
          <p className="marca-sub">{BRAND.subtitulo}</p>
          <hr />
          <p className="marca-slogan">{BRAND.slogan}</p>
        </div>
        <p className="entrada-proposito">
          Talhões, safras, rebanho, máquinas e caixa da propriedade numa única plataforma, com os números calculados para você.
        </p>
      </section>
      <section className="entrada-form">
        <form onSubmit={submit}>
          <h2>{modo === 'entrar' ? 'Entrar na sua conta' : 'Criar conta'}</h2>
          {modo === 'criar' && (
            <>
              <label className="campo">
                <span>Seu nome</span>
                <input value={form.nome} onChange={set('nome')} autoComplete="name" />
              </label>
              <label className="campo">
                <span>Nome da propriedade</span>
                <input value={form.fazenda} onChange={set('fazenda')} placeholder="Ex.: Fazenda Boa Vista" />
              </label>
            </>
          )}
          <label className="campo">
            <span>E-mail</span>
            <input type="email" required value={form.email} onChange={set('email')} autoComplete="email" />
          </label>
          <label className="campo">
            <span>Senha</span>
            <input
              type="password"
              required
              minLength={modo === 'criar' ? 8 : undefined}
              value={form.senha}
              onChange={set('senha')}
              autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
            />
            {modo === 'criar' && <small className="dica">Mínimo de 8 caracteres.</small>}
          </label>
          {erro && (
            <p className="form-erro" role="alert">
              {erro}
            </p>
          )}
          <button className="btn primario grande" disabled={busy}>
            {busy ? 'Aguarde…' : modo === 'entrar' ? 'Entrar' : 'Criar conta'}
          </button>
          <p className="alternar">
            {modo === 'entrar' ? 'Ainda não tem conta? ' : 'Já tem conta? '}
            <button
              type="button"
              className="btn texto"
              onClick={() => {
                setModo(modo === 'entrar' ? 'criar' : 'entrar');
                setErro('');
              }}
            >
              {modo === 'entrar' ? 'Criar conta' : 'Entrar'}
            </button>
          </p>
          <p className="muted small" style={{ textAlign: 'center' }}>
            <a href="/apresentacao/">Conheça o Integrare</a>
          </p>
        </form>
      </section>
    </div>
  );
}
