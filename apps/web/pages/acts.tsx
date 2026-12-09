import { Layout } from '../components/Layout';

const acts: Array<{
  number: string;
  project: string;
  client: string;
  status: string;
  amount: string;
}> = [];

export default function ActsPage() {
  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Акт, гарын үсэг, Ибаримт</p><h1>Акт ба нэхэмжлэх</h1></div>
        <button className="primary-button">+ Акт үүсгэх</button>
      </section>
      <section className="panel">
        <div className="panel-header">
          <div><p className="eyebrow">Баталгаажуулалт шаардлагатай</p><h2>Актын жагсаалт</h2></div>
        </div>
        <div className="table">
          {acts.length === 0 ? (
            <div className="empty-state">Одоохондоо акт үүсгэгдээгүй байна.</div>
          ) : acts.map((act) => (
            <div className="table-row act-row" key={act.number}>
              <div><strong>{act.project}</strong><small>{act.number} · {act.client}</small></div>
              <span className="status purple">{act.status}</span>
              <strong>{act.amount}</strong>
              <button className="secondary-button">Харах</button>
            </div>
          ))}
        </div>
      </section>
    </Layout>
  );
}
