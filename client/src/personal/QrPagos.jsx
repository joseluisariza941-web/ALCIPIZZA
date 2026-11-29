// Pestaña "QR de Pago" de la mesera: todos los códigos QR de los métodos de pago, grandes para mostrarlos al cliente.

/** @param {{ pagos: { codigo:string, nombre:string, numero?:string, activo?:boolean, qrUrl?:string|null }[] }} p */
export default function QrPagos({ pagos }) {
  const conQr = pagos.filter(x => x.activo !== false && x.qrUrl);
  if (!conQr.length) {
    return <p className="sm" style={{ margin: '1rem 0' }}>Aún no hay códigos QR de pago. Cocina los sube en Ajustes, en Métodos de pago.</p>;
  }
  return (
    <div data-testid="qr-pagos" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
      {conQr.map(x => (
        <div className="card" key={x.codigo} style={{ textAlign: 'center' }}>
          <h3>{x.nombre}</h3>
          {x.numero && <p><b>{x.numero}</b></p>}
          <img src={x.qrUrl || ''} alt={`QR de pago ${x.nombre}`} style={{ width: '100%', maxWidth: 320, display: 'block', margin: '.6rem auto' }} />
        </div>
      ))}
    </div>
  );
}
