import { Layout } from '../components/Layout';

const transactions: Array<{
  date: string;
  description: string;
  category: string;
  account: string;
  amount: string;
  positive: boolean;
}> = [];

export default function AccountingPage() {
  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Орлого, зарлага, авлага</p><h1>Санхүү</h1></div>
        <button className="primary-button">+ Шинэ гүйлгээ</button>
      </section>
      <section className="stat-grid accounting-stats">
        <article className="stat-card"><span>Бэлэн мөнгө</span><strong>0₮</strong><small>Касс + банк</small></article>
        <article className="stat-card"><span>Авлага</span><strong>0₮</strong><small>Мэдээлэл бүртгэгдээгүй</small></article>
        <article className="stat-card"><span>Өглөг</span><strong>0₮</strong><small>Мэдээлэл бүртгэгдээгүй</small></article>
        <article className="stat-card"><span>Зээлийн төлөлт</span><strong>0₮</strong><small>Мэдээлэл бүртгэгдээгүй</small></article>
      </section>
      <section className="panel">
        <div className="panel-header">
          <div><p className="eyebrow">Сүүлийн гүйлгээ</p><h2>Банкны хуулга</h2></div>
          <div className="header-actions"><button className="secondary-button">Экспорт</button><button className="secondary-button">Тайлан</button></div>
        </div>
        <div className="table">
          {transactions.length === 0 ? (
            <div className="empty-state">Одоохондоо санхүүгийн гүйлгээ байхгүй байна.</div>
          ) : transactions.map((transaction) => (
            <div className="table-row accounting-row" key={transaction.description}>
              <div><strong>{transaction.description}</strong><small>{transaction.date}</small></div>
              <span className="status">{transaction.category}</span>
              <small>{transaction.account}</small>
              <strong className={transaction.positive ? 'positive' : 'negative'}>{transaction.amount}</strong>
            </div>
          ))}
        </div>
      </section>
    </Layout>
  );
}
