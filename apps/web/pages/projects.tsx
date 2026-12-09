import { Layout } from '../components/Layout';
import { projects } from '../lib/data';

export default function ProjectsPage() {
  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Гэрээ, хэрэгжүүлэлт, акт</p><h1>Ажил / Төслүүд</h1></div>
        <button className="primary-button">+ Шинэ төсөл</button>
      </section>
      <section className="filter-bar">
        {['Бүгд', 'Төлөвлөгдсөн', 'Ажилж байна', 'Акт хүлээгдэж байна', 'Дууссан'].map((item, index) => (
          <button key={item} className={index === 0 ? 'filter active' : 'filter'}>{item}</button>
        ))}
      </section>
      <section className="project-grid">
        {projects.length === 0 ? (
          <div className="empty-state wide-empty">Одоохондоо төсөл бүртгэгдээгүй байна.</div>
        ) : projects.map((project) => (
          <article className="project-card" key={project.id}>
            <div className="project-card-header">
              <span>{project.id}</span>
              <span className="status purple">{project.status}</span>
            </div>
            <h2>{project.name}</h2>
            <p>{project.client}</p>
            <div className="project-meta"><span>Эхлэх {project.date}</span><strong>{project.amount}</strong></div>
            <button className="secondary-button full">Ажилын мэдээлэл</button>
          </article>
        ))}
      </section>
    </Layout>
  );
}
