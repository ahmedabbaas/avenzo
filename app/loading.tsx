import BrandLogo from "../components/brand-logo";

export default function Loading() {
  return (
    <main className="avenzo-route-loading" role="status" aria-label="Loading AVENZO">
      <header className="avenzo-route-loading-brand"><BrandLogo size={36} priority /><b>AVENZO</b></header>
      <div className="avenzo-route-loading-layout">
        <aside><i /><i /><i /><i /><i /></aside>
        <section>
          <div className="avenzo-route-loading-title" />
          <div className="avenzo-route-loading-stories">{Array.from({ length: 5 }, (_, i) => <i key={i} />)}</div>
          <article><header><i /><span /></header><div className="avenzo-route-loading-media" /><footer><i /><i /><i /></footer></article>
          <article className="avenzo-route-loading-secondary"><header><i /><span /></header><div className="avenzo-route-loading-media" /></article>
        </section>
        <aside className="avenzo-route-loading-right"><i /><i /><i /></aside>
      </div>
    </main>
  );
}
