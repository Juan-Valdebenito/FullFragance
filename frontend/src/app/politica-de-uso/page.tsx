import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/shared/components/Footer";
import { Header } from "@/shared/components/Header";
import styles from "../legal.module.css";

export const metadata: Metadata = {
  title: "Política de uso",
  description: "Condiciones de uso y alcance de la plataforma FullFragance.",
  alternates: { canonical: "/politica-de-uso" },
};

export default function UsePolicyPage() {
  return <>
    <Header />
    <main className={`container ${styles.page}`}>
      <section className={styles.hero}>
        <p className="eyebrow">Legal</p>
        <h1>Política de uso de la web</h1>
        <p>FullFragance es una herramienta informativa para comparar perfumes y precios publicados por tiendas. Estas condiciones explican qué hacemos, qué no hacemos y las reglas para utilizar la plataforma de forma segura.</p>
        <div className={styles.meta}><span>Versión 1.2 · 28 de diciembre de 2026</span><span>Aplica a visitantes y cuentas registradas</span></div>
      </section>

      <section className={styles.content}>
        <article className={styles.section}>
          <h2>1. Aceptación y naturaleza del servicio</h2>
          <p>Al navegar, crear una cuenta o usar cualquier función de FullFragance aceptas estas condiciones y nuestra <Link href="/politica-de-datos">Política de datos y privacidad</Link>. La plataforma compara información de perfumes y precios para apoyar una decisión de compra; <strong>no es una tienda, no vende productos, no es intermediaria, mandataria, agente, representante ni garante de ninguna tienda, no procesa pagos, no despacha pedidos y no presta servicio postventa</strong>. Nuestro único rol es mostrar, de forma referencial, información que las tiendas publican en sus propios sitios.</p>
        </article>

        <article className={styles.section}>
          <h2>2. La compra es exclusivamente entre tú y la tienda</h2>
          <ul>
            <li>Los precios, disponibilidad, promociones, imágenes, descripciones, tiempos de despacho y condiciones de venta pueden cambiar sin aviso por decisión de cada tienda, y pueden contener retrasos o errores de captura ajenos a FullFragance.</li>
            <li>Antes de comprar, debes confirmar el precio final, stock, costos de envío, medios de pago, garantía y características directamente en el sitio o canal oficial de la tienda.</li>
            <li>Toda compra, pago, despacho, cambio, devolución, garantía o reclamo se gestiona exclusivamente entre la persona compradora y la tienda elegida. FullFragance no participa en esa relación y <strong>no asume responsabilidad alguna si una tienda no despacha, no responde, se demora, entrega un producto distinto, dañado o no original, realiza un cobro indebido, cierra operaciones o incumple de cualquier otra forma</strong> lo ofrecido en su sitio.</li>
            <li>Si tienes un problema con una compra, debes resolverlo directamente con la tienda a través de sus canales oficiales de atención al cliente y, si no hay respuesta, puedes recurrir a <a href="https://www.sernac.cl" target="_blank" rel="noopener noreferrer">SERNAC</a> u otras instancias de protección al consumidor que correspondan.</li>
            <li>Que un perfume o una tienda aparezca en el comparador no implica que FullFragance la haya auditado, certificado, avalado o verificado como confiable; incorporamos tiendas para ampliar la comparación de precios, no como una recomendación de compra.</li>
          </ul>
        </article>

        <article className={styles.section}>
          <h2>3. Enlaces, marcas y contenido de terceros</h2>
          <p>Incluimos enlaces a sitios de terceros para facilitar la consulta de una oferta. Al salir de FullFragance se aplican las condiciones, privacidad, seguridad y prácticas del sitio de destino, sobre las que no tenemos control ni responsabilidad. Las marcas, nombres comerciales, imágenes y contenidos de tiendas pertenecen a sus respectivos titulares; su presencia sirve únicamente para identificar y comparar productos, y no implica patrocinio, afiliación, aprobación, sociedad ni relación comercial entre esa tienda y FullFragance, salvo los enlaces de afiliado de Mercado Libre y las tiendas con la etiqueta &quot;Colaboradora&quot;, que detallamos en <Link href="/sobre-nosotros">Sobre nosotros</Link>.</p>
        </article>

        <article className={styles.section}>
          <h2>4. Uso permitido</h2>
          <ul>
            <li>Usar la web para comparar perfumes, explorar precios, guardar favoritos y recibir recomendaciones personales.</li>
            <li>Crear una cuenta con información correcta y mantener protegidas tus credenciales.</li>
            <li>Usar los resultados como apoyo informativo, respetando los derechos de FullFragance, de las tiendas y de otros usuarios.</li>
          </ul>
        </article>

        <article className={styles.section}>
          <h2>5. Uso no permitido</h2>
          <ul>
            <li>Extraer, copiar, indexar o recolectar datos de forma automatizada, masiva o que afecte la disponibilidad del servicio, salvo autorización previa y escrita.</li>
            <li>Intentar vulnerar accesos, eludir medidas de seguridad, introducir código malicioso, suplantar identidades o interferir con el funcionamiento del sitio.</li>
            <li>Usar el contenido para engañar, infringir derechos de terceros, realizar actividades ilícitas o presentar los datos de la plataforma como propios sin autorización.</li>
          </ul>
        </article>

        <article className={styles.section}>
          <h2>6. Cuentas y medidas ante abuso</h2>
          <p>Eres responsable de la actividad realizada con tu cuenta y de mantener en reserva tu contraseña. Si detectamos actividad razonablemente sospechosa, fraudulenta, perjudicial o contraria a estas condiciones, podremos limitar, suspender o cerrar el acceso de forma proporcional, y adoptar las medidas necesarias para resguardar la seguridad del servicio y de sus usuarios.</p>
        </article>

        <article className={styles.section}>
          <h2>7. Disponibilidad, cambios y responsabilidad</h2>
          <p>Podemos actualizar, corregir, limitar o retirar funciones, fuentes de información, tiendas y contenidos cuando sea necesario para operar, mejorar o proteger la plataforma. Procuramos que la información sea útil y actual, pero no garantizamos que el servicio esté disponible sin interrupciones ni que los datos de terceros sean completos, exactos o estén libres de errores.</p>
          <p>En la máxima medida permitida por la ley, FullFragance, sus fundadores y colaboradores no responden por ningún daño, perjuicio o pérdida directa, indirecta, incidental o emergente (incluyendo lucro cesante, daño moral, pagos no reembolsados, o costos de reemplazo) que se origine en: (a) decisiones de compra tomadas con base en información referencial de la plataforma; (b) el incumplimiento, demora, error, fraude, insolvencia o cualquier otra conducta de una tienda listada en el comparador; (c) la calidad, originalidad, garantía o servicio postventa de un producto adquirido en una tienda externa; o (d) interrupciones del servicio, fallas técnicas o contenidos de sitios de terceros enlazados. Estas exclusiones no limitan derechos irrenunciables del consumidor ni responsabilidades que la ley prohíba excluir.</p>
        </article>

        <article className={styles.section}>
          <h2>8. Ley aplicable y vigencia</h2>
          <p>Estas condiciones se rigen por las leyes de Chile, sin perjuicio de las normas imperativas de protección al consumidor u otras que resulten aplicables. Podemos modificarlas por cambios operativos, técnicos o legales; la versión vigente se publicará en esta página con su fecha de actualización.</p>
        </article>

        <article className={`${styles.section} ${styles.callout}`}>
          <h2>9. Contacto</h2>
          <div className={styles.contact}>
            <p>Para consultas sobre estas condiciones, errores de información o solicitudes de corrección, contáctanos en:</p>
            <a href="mailto:fullfragance67@gmail.com">fullfragance67@gmail.com</a>
          </div>
        </article>
      </section>
    </main>
    <Footer compact />
  </>;
}
