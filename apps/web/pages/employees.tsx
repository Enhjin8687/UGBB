import { Layout } from '../components/Layout';
import { employees } from '../lib/data';

export default function EmployeesPage() {
  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Ажил, цаг, цалин тооцоо</p><h1>Ажилтан</h1></div>
        <button className="primary-button">+ Ажилтан нэмэх</button>
      </section>
      <section className="panel">
        <div className="panel-header">
          <div><p className="eyebrow">Энэ сарын тооцоо</p><h2>Ажилтны жагсаалт</h2></div>
          <button className="secondary-button">Цалинг тооцох</button>
        </div>
        <div className="table employee-table">
          <div className="table-row employee-head"><strong>Ажилтан</strong><strong>Төрөл</strong><strong>Ажил</strong><strong>Цаг</strong><strong>Тооцоо</strong></div>
          {employees.length === 0 ? (
            <div className="empty-state">Одоохондоо ажилтан бүртгэгдээгүй байна.</div>
          ) : employees.map((employee) => (
            <div className="table-row" key={employee.name}>
              <div className="person"><div className="avatar">{employee.name.slice(0, 2)}</div><div><strong>{employee.name}</strong><small>{employee.role}</small></div></div>
              <span className="status">{employee.type}</span>
              <strong>{employee.projects}</strong>
              <strong>{employee.hours} ц</strong>
              <strong>{employee.payable}</strong>
            </div>
          ))}
        </div>
      </section>
    </Layout>
  );
}
