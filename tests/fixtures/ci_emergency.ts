// Invented contract (no real client data) reproducing the patterns that broke the comparison in production:
// a notice period next to a payment sub-clause, reviewer comments and page footers glued to clauses, empty clause
// slots, a clause rewritten under the same number, renumbering, a negation, a party swap and a reading slip.
const footer = (n: number) => `${n} Contrato de Prestação de Serviços nº ABC 07/2031`;
const page = (n: number, body: string) => `[page ${n}]\n${body}\n\n${footer(n)}`;

export const EMERG_V1 = [
  page(1, `# Contrato de Atendimento de Emergência

1. CLÁUSULA PRIMEIRA – OBJETO

1.1. A CONTRATADA prestará à CONTRATANTE serviços de atendimento de emergência nas rodovias indicadas no ANEXO I.

1.2. Nova cláusula sugerida

1.3. Nova cláusula sugerida`),
  page(2, `2. CLÁUSULA SEGUNDA – PAGAMENTO

2.1. A CONTRATANTE pagará o valor mensal de R$ 40.000,00 em até 30 (trinta) dias após a emissão da nota fiscal.

2.2. Em caso de atraso no pagamento, incidirá multa de 2% sobre o valor em aberto.

2.3. A CONTRATADA poderá suspender os serviços caso o atraso de pagamento seja superior a 45 (quarenta e cinco) dias.`),
  page(3, `6. CLÁUSULA SEXTA – PRAZO DE VALIDADE E RESCISÃO

6.1. O Contrato será encerrado após o término completo da execução dos serviços.

6.2. A CONTRATANTE poderá rescindir o contrato a qualquer tempo, desde que comunique a sua intenção, por escrito, com antecedência de 15 (quinze) dias, sem qualquer direito de indenização ou penalidade para qualquer parte.

6.2.1. Rescindido o contrato, o pagamento dos serviços será feito com base nos serviços efetivamente executados, desde que devidamente comprovados.

6.3. A CONTRATADA não poderá subcontratar os serviços sem autorização prévia da CONTRATANTE.`),
  page(4, `7. CLÁUSULA SÉTIMA – DOCUMENTOS

7.1. A CONTRATADA deverá apresentar mensalmente as certidões de regularidade fiscal.

7.2. Os relatórios de atendimento serão entregues em até 5 (cinco) dias úteis após cada ocorrência.

7.3. A CONTRATADA deverá manter vigentes e regulares, durante toda a vigência da prestação de serviços, todas as licenças necessárias para execução dos Serviços, bem como seguros legalmente exigidos.
Comentado [MZ16]: Caso a CONTRATANTE atrase o pagamento por período superior a 30 (trinta) dias.
Comentado [MZ17]: Sugiro a seguinte redação para a cláusula de seguros, com cobertura mínima de R$ 500.000,00.

7.4. A CONTRATANTE será responsável pela sinalização da pista durante o atendimento.`),
  page(5, `8. CLÁUSULA OITAVA – CANAIS DE COMUNICAÇÃO

8.1. CONTRATANTE: Fulano de Tal – Rua das Acácias, nº 100, Belo Horizonte/MG – Telefone: (31) 0000-0000 – E-mail: fulano@exemplo.com.br.

9. CLÁUSULA NONA – DISPOSIÇÕES FINAIS

9.1. As PARTES elegem o foro da comarca de Belo Horizonte para dirimir controvérsias.

9.2. O presente Contrato não confere a qualquer das PARTES direito de exclusividade.

9.3. A tolerância de uma das PARTES não implica novação.`),
].join("\n");

export const EMERG_V2 = [
  page(1, `# Contrato de Atendimento de Emergência

1. CLÁUSULA PRIMEIRA – OBJETO

1.1. A CONTRATADA prestará à CONTRATANTE serviços de atendimento de emergência nas rodovias indicadas no ANEXO I.

1.2. A CONTRATANTE se obriga a efetuar, com regularidade e pontualidade, os pagamentos devidos à CONTRATADA.`),
  page(2, `2. CLÁUSULA SEGUNDA – PAGAMENTO

2.1. A CONTRATANTE pagará o valor mensal de R$ 40.000,00 em até 30 (trinta) dias após a emissão da nota fiscal.

2.2. Em caso de atraso no pagamento, incidirá multa de 2% sobre o valor em aberto.

2.3. A CONTRATADA poderá suspender os serviços caso o atraso de pagamento seja superior a 45 (quarenta e cinco) dias.`),
  page(3, `6. CLÁUSULA SEXTA – PRAZO DE VALIDADE E RESCISÃO

6.1. O Contrato será encerrado após o término completo da execução dos servicos.

6.2. A CONTRATANTE poderá rescindir o contrato a qualquer tempo, desde que comunique a sua intenção, por escrito, com antecedência de 30 (trinta) dias, sem qualquer direito de indenização ou penalidade para qualquer parte.

6.2.1. Rescindido o contrato, o pagamento dos serviços será feito com base nos serviços efetivamente executados, desde que devidamente comprovados.

6.3. A CONTRATADA poderá subcontratar os serviços sem autorização prévia da CONTRATANTE.`),
  page(4, `7. CLÁUSULA SÉTIMA – DOCUMENTOS

7.1. A CONTRATADA deverá apresentar mensalmente as certidões de regularidade fiscal;

7.2. Os relatórios de atendimento serão entregues em até 5 (cinco) dias úteis após cada ocorrência.

7.3. A CONTRATADA deverá manter vigentes e regulares, durante toda a vigência da prestação de serviços, todas as licenças necessárias para execução dos Serviços, bem como seguros legalmente exigidos.

7.4. A CONTRATADA será responsável pela sinalização da pista durante o atendimento.`),
  page(5, `8. CLÁUSULA OITAVA – CANAIS DE COMUNICAÇÃO

8.1. CONTRATANTE: Beltrano de Souza, brasileiro, engenheiro – Telefone: (31) 1111-1111 – E-mail: beltrano@exemplo.com.br.

9. CLÁUSULA NONA – DISPOSIÇÕES FINAIS

9.1. As PARTES elegem o foro da comarca de Belo Horizonte para dirimir controvérsias.

9.2. A tolerância de uma das PARTES não implica novação.`),
].join("\n");
