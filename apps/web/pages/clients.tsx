import { Layout } from '../components/Layout';
import { clients } from '../lib/data';

export default function ClientsPage() {
  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Байгууллагын мэдээлэл</p><h1>Харилцагч</h1></div>
        <button className="primary-button">+ Харилцагч нэмэх</button>
      </section>
      <section className="panel">
        <div className="panel-header">
          <div><p className="eyebrow">Нийт {clients.length} харилцагч</p><h2>Бүртгэлтэй байгууллагууд</h2></div>
          <input className="search" placeholder="Нэр, РД-гаар хайх" />
        </div>
        <div className="client-grid">
          {clients.length === 0 ? (
            <div className="empty-state wide-empty">Одоохондоо харилцагч бүртгэгдээгүй байна.</div>
          ) : clients.map((client) => (
            <article className="client-card" key={client.rd}>
              <div className="client-avatar">{client.name.slice(0, 2)}</div>
              <div className="client-name"><strong>{client.name}</strong><small>РД: {client.rd}</small></div>
              <dl>
                <div><dt>Холбоо барих</dt><dd>{client.contact}</dd></div>
                <div><dt>Утас</dt><dd>{client.phone}</dd></div>
                <div><dt>Ажил</dt><dd>{client.projects}</dd></div>
                <div><dt>Үлдэгдэл</dt><dd>{client.balance}</dd></div>
              </dl>
              <button className="secondary-button">Дэлгэрэнгүй</button>
            </article>
          ))}
        </div>
      </section>
    </Layout>
  );
}
