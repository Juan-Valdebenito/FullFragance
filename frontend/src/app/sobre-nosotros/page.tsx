import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/shared/components/Footer";
import { DONATION_URL } from "@/shared/social";
import { Header } from "@/shared/components/Header";
import styles from "../legal.module.css";

export const metadata: Metadata = {
  title: "Sobre nosotros",
  description: "Quiénes están detrás de FullFragance, por qué creamos un comparador de precios de perfumes en Chile y cómo se financia.",
  alternates: { canonical: "/sobre-nosotros" },
};

export default function AboutPage() {
  return <>
    <Header />
    <main className={`container ${styles.page}`}>
      <section className={styles.hero}>
        <p className="eyebrow">Nosotros</p>
        <h1>Sobre FullFragance</h1>
        <p>FullFragance es un comparador de precios de perfumes originales en Chile. Lo creamos para que encontrar dónde comprar un perfume no signifique abrir diez pestañas y revisar tienda por tienda.</p>
        <div className={styles.meta}><span>Temuco, Chile</span><span>Desde julio de 2026</span></div>
      </section>

      <section className={styles.content}>
        <article className={styles.section}>
          <h2>Por qué existe</h2>
          <p>Comprar un perfume en Chile suele empezar igual: buscas el nombre, aparece en varias tiendas y cada una lo publica con un precio, un tamaño y una descripción distintos. Comparar a mano toma tiempo y es fácil confundir un Eau de Toilette con un Eau de Parfum, o un frasco de 100 ml con uno de 50 ml.</p>
          <p>Quisimos alivianar esa búsqueda: juntar en un solo lugar el mismo perfume publicado por distintas tiendas, ordenarlo de más barato a más caro y dejar que cada persona decida dónde comprar.</p>
        </article>

        <article className={styles.section}>
          <h2>Quiénes somos</h2>
          <p>FullFragance es un proyecto independiente creado y desarrollado por dos personas en Temuco:</p>
          <ul>
            <li><strong>Benjamín Cantero</strong>, cofundador y desarrollador.</li>
            <li><strong>Juan Pablo Valdebenito</strong>, cofundador y desarrollador.</li>
          </ul>
          <p>Empezamos el 16 de julio de 2026. Entre julio y agosto construimos el sitio, el servidor y el sistema que lee los precios publicados por las tiendas; en septiembre lo pusimos en línea en fullfragance.cl. Todo el diseño, el código y el catálogo los hacemos nosotros dos.</p>
        </article>

        <article className={styles.section}>
          <h2>Cómo funciona</h2>
          <p>Una vez al día revisamos los perfumes publicados por tiendas chilenas, agrupamos las publicaciones que corresponden al mismo producto y mostramos sus precios lado a lado. El detalle de qué tiendas revisamos y cómo decidimos que dos publicaciones son el mismo perfume está en <Link href="/como-comparamos">Cómo comparamos los precios</Link>.</p>
          <p>También escribimos <Link href="/guias">guías</Link> con lo que aprendemos al comparar: diferencias entre concentraciones, marcas que se repiten en las tiendas y qué revisar antes de comprar.</p>
        </article>

        <article className={styles.section}>
          <h2>Cómo se financia</h2>
          <p>FullFragance es gratuito y se financia de tres maneras: publicidad de Google AdSense, identificada como &quot;Publicidad&quot;; enlaces de afiliado de Mercado Libre, por los que podemos recibir una comisión si compras; y acuerdos con tiendas que llevan la etiqueta &quot;Colaboradora&quot;. No vendemos perfumes ni procesamos pagos: cuando eliges una tienda, la compra se hace directamente en su sitio.</p>
          <p>También puedes apoyarnos con una donación para mantener el sitio gratis y los precios actualizados. <a href={DONATION_URL} target="_blank" rel="noopener noreferrer">Invítanos un café</a>.</p>
          <p>Mercado Libre, cuando está disponible, aparece primero en la lista. Las demás tiendas se ordenan sólo por stock y precio, incluidas las colaboradoras: el acuerdo les da la etiqueta, no una mejor posición. El &quot;mejor precio&quot; nunca considera a Mercado Libre.</p>
        </article>

        <article className={`${styles.section} ${styles.callout}`}>
          <h2>Contacto</h2>
          <div className={styles.contact}>
            <p>¿Encontraste un precio que no coincide, quieres sugerir una tienda o tienes una consulta? Escríbenos y te respondemos.</p>
            <a href="mailto:fullfragance67@gmail.com">fullfragance67@gmail.com</a>
          </div>
        </article>
      </section>
    </main>
    <Footer compact />
  </>;
}
