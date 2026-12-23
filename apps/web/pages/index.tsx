import { Layout } from '../components/Layout';
import { projects } from '../lib/data';
import Link from 'next/link';

export default function Dashboard() {
  return (
    <Layout>
      <section className="page-heading">
        <div>
          <p className="eyebrow">Өнөөдрийн хяналт</p>
          <h1>Сайн байна уу</h1>
        </div>
        <Link className="primary-button" href="/projects">+ Шинэ ажил</Link>
      </section>

      <section className="stat-grid">
        <article className="stat-card"><span>Энэ сарын орлого</span><strong>0₮</strong><small>Мэдээлэл бүртгэгдээгүй</small></article>
        <article className="stat-card"><span>Энэ сарын зарлага</span><strong>0₮</strong><small>Мэдээлэл бүртгэгдээгүй</small></article>
        <article className="stat-card"><span>Хүлээн аваагүй авлага</span><strong>0₮</strong><small>Мэдээлэл бүртгэгдээгүй</small></article>
        <article className="stat-card"><span>Ажиллаж буй төсөл</span><strong>0</strong><small>Мэдээлэл бүртгэгдээгүй</small></article>
      </section>

      <section className="dashboard-grid">
        <article className="panel wide">
          <div className="panel-header">
            <div><p className="eyebrow">Ажлын мөр</p><h2>Сүүлийн үйл явдал</h2></div>
            <Link className="text-button" href="/projects">Бүгдийг харах</Link>
          </div>
          <div className="table">
            {projects.length === 0 ? (
              <div className="empty-state">Одоохондоо ажлын мэдээлэл байхгүй байна.</div>
            ) : projects.map((project) => (
              <div className="table-row" key={project.id}>
                <div><strong>{project.name}</strong><small>{project.id} · {project.client}</small></div>
                <span className={`status ${project.status.includes('Акт') ? 'purple' : project.status.includes('Төлбөр') ? 'orange' : ''}`}>{project.status}</span>
                <small>{project.date}</small>
                <strong>{project.amount}</strong>
              </div>
            ))}
          </div>
        </article>

        <article className="panel">
          <div className="panel-header"><div><p className="eyebrow">Санхүү</p><h2>Өнөөдрийн төлөвлөгөө</h2></div></div>
          <div className="cashflow">
            <div><span>Гарын орлого</span><strong>0₮</strong></div>
            <div><span>Төлөвлөсөн зарлага</span><strong>0₮</strong></div>
            <div className="progress"><span style={{ width: '0%' }} /></div>
            <p>Санхүүгийн мэдээлэл бүртгэгдээгүй байна.</p>
          </div>
        </article>
      </section>
    </Layout>
  );
}
