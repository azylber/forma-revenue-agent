// Listing markup as served by leveamesa.com.br (Loja Integrada) on 29/11/2026, reduced to the elements the parser
// reads. Product names, prices and ids are the real ones from that day.
type Item = [id: string, label: string, slug: string, price: string, was?: string, unavailable?: boolean];
const item = ([id, label, slug, price, was, unavailable]: Item, cat: string) => `
<li class="span3">
<div class="listagem-item prod-id-${id}  prod-cat-7745204 prod-cat-${cat}" data-id="${id}">
  <a href="https://www.leveamesa.com.br/${slug}" class="produto-sobrepor" title="${label}"></a>
  <div class="imagem-produto has-zoom"><img src="https://cdn.awsli.com.br/300x300/1734/1734370/produto/${id}/foto-${id}.jpg" alt="${label}" class="imagem-principal" /></div>
  <div class="info-produto">
    <a href="https://www.leveamesa.com.br/${slug}" class="nome-produto cor-secundaria">
      ${label}
    </a>
    <div class="produto-sku hide">S2</div>
    <div><div class="preco-produto destaque-preco ${was ? "com-promocao" : ""}"><div>
      ${was ? `<s class="preco-venda titulo">\n        R$ ${was}\n      </s>` : ""}
      <strong class="preco-promocional cor-principal titulo">
        R$ ${price}
      </strong>
    </div></div></div>
  </div>
  ${unavailable ? '<div class="bandeiras-produto"><span class="bandeira-indisponivel">Indisponível</span></div>' : '<div class="acoes-produto hidden-phone"><a href="https://www.leveamesa.com.br/carrinho/produto/' + id + '/adicionar" class="botao botao-comprar principal">Comprar</a></div>'}
</div>
</li>`;
const page = (items: Item[], cat: string) => `<!DOCTYPE html><html><head><meta name="generator" content="Loja Integrada" /></head><body>
<script>$('.listagem-item').click(function(){});</script>
<ul>${items.map((i) => item(i, cat)).join("\n")}</ul>
<footer><p>Produto esgotado? Avise-me quando estiver disponível.</p><span class="indisponivel">Indisponível</span></footer>
<script>var t = "esgotado";</script></body></html>`;

export const PAGES_HTML: Record<string, string> = {
  "/carnes-e-frutos-do-mar": page([
    ["86123976", "Quibe de forno com cream cheese, quinoa e mix de legumes (low carb) - 400g", "quibe-de-forno-com-cream-cheese-quinoa-e-mix-de-legumes-low-carb", "34,00"],
    ["74545220", "Carne com abobrinha, purê de inhame e brócolis (low carb/ gl&uacute;ten free/ lac free) - 400g", "patinho-com-pure-de-inhame-temperado-gluten-freelac-free", "32,00"],
    ["268017673", "Carne cremosa com purê de batata-doce (sem glúten) - 400g", "carne-cremosa-com-pure-de-batata-doce-sem-gluten-400g", "36,00"],
    ["152958606", "Salmão com molho de ervas, salada de grão de bico e repolho refogado - 380g", "salmao-com-molho-de-ervas-salada-de-grao-de-bico-e-repolho-refogado", "70,00"],
    ["999", "Prato esgotado de teste (glúten free) - 400g", "prato-esgotado", "30,00", undefined, true],
  ], "7745231"),
  "/frango": page([
    ["86125497", "Nugget caseiro de frango com baroa, arroz integral e feijão (lac free) - 400g", "nugget-artesanal-de-frango-com-baroa-arroz-integral-e-feijao-lac-free", "32,00"],
    ["256071038", "PF Natureba (frango em cubos com arroz integral, feijão azuki, cenoura e couve) - 400g", "pf-natureba", "32,00"],
  ], "7745233"),
  "/vegetarianos-e-veganos": page([
    ["74546571", "Lasanha de shitake e alho-poró com molho de tomate artesanal (vegetariano) - 400g", "lasanha-de-shitake-e-alho-poro-ao-sugo-veg", "38,00"],
    ["152958774", "Torta fit de farinha de amêndoa com alho-poró, cenoura e ricota (low carb) - 250g", "torta-low-carb-de-farinha-de-amendoa-com-alho-poro-cenoura-e-ricota", "26,00"],
    ["74546862", "Moqueca de banana-da-terra com cuscuz marroquino (lac free/ vegano) - 400g", "moqueca-de-banana-da-terra-com-cuscuz-marroquino-lac-free-vegano", "36,00"],
  ], "7745234"),
  "/cremes-e-sopas": page([
    ["74547505", "Sopa Detox de legumes (low carb/ glúten free/ lac free/ vegano) - 400g", "sopa-detox-de-cenoura-repolho-aipo-couve-flor-e-abobrinha-gluten-free-lac-free-low-carb-vegano", "20,00"],
    ["74547216", "Caldo verde: batata inglesa e couve (low carb/ glúten free/ lac free/ vegano) - 400g", "caldo-verde-gluten-free-lac-free-vegano", "20,00"],
  ], "7745238"),
  "/pacotes": page([
    ["83807783", "Pacote Leve Vegetariano (10 pratos) - 10% de DESCONTO", "pacote-vegetariano", "302,40", "336,00"],
    ["83807646", "Pacote Leve Emagrecimento | Low Carb (10 pratos) - 10% de DESCONTO", "pacote-low-carb", "309,60", "344,00"],
  ], "8445011"),
};
