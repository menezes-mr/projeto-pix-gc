# Monitoramento

Em Linux, inicie a aplicação com `docker compose up -d --build`. Configure uma senha forte fora do repositório e inicie a stack independente:

```sh
export GRAFANA_ADMIN_PASSWORD='defina-uma-senha-forte'
export GRAFANA_ROOT_URL='http://localhost:13001/'
docker compose -p pix-monitoring -f monitoring/compose.yml up -d
```

Acesse http://localhost:13001 (usuário padrão `admin`) e consulte os alvos em http://localhost:19090/targets. A senha inicial só é aplicada na criação do volume Grafana.

### Acesso pelo IP da VPS

Na VPS, na pasta do projeto, configure a senha e a URL com o IP público antes de iniciar ou atualizar o monitoramento:

```sh
export GRAFANA_ADMIN_PASSWORD='defina-uma-senha-forte'
export GRAFANA_ROOT_URL='http://IP_DA_VPS:13001/'
docker compose -p pix-monitoring -f monitoring/compose.yml up -d
```

Substitua `IP_DA_VPS` pelo IP público e acesse `http://IP_DA_VPS:13001` no navegador. Libere a porta TCP 13001 no firewall da VPS e, se necessário, no painel do provedor. O Grafana fica acessível pela rede e o acesso via HTTP não criptografa a senha nem os dados; prefira HTTPS com domínio e proxy para uso permanente. Para restringir o acesso, permita a porta apenas para IPs confiáveis.

A stack usa rede do host Linux; as portas 13001, 19090, 9100 e 9464 precisam estar disponíveis. O backend publica 9464 apenas no localhost. Não exponha as portas de métricas no proxy. Para atualizar, repita o comando `up -d` com as mesmas variáveis. Os volumes persistem após `down`; não use `down -v` se desejar manter os dados. A retenção do Prometheus é de 15 dias.

## Métricas PIX

O dashboard apresenta operações por tipo e resultado, falhas por categoria, tempo de processamento p95, agendamentos pendentes e atrasados e percentual de erros HTTP 5xx. Atrasados são agendamentos ainda pendentes cuja data já chegou; a rotina roda a cada minuto, portanto um atraso breve é esperado.

`pix_operacoes_total` e `pix_operacao_duracao_seconds` são métricas em memória, reiniciadas com o backend; não são registros financeiros. Falhas usam categorias genéricas, sem dados pessoais. Agendamentos pendentes são consultados no banco a cada coleta; se o banco estiver indisponível, a coleta de métricas falha. A duração cobre a execução do serviço, incluindo rejeições. Agendamento criado aparece como transferência pendente; execução, cancelamento e estorno têm tipos próprios. Um resultado vazio na execução concorrente não é contado. Para números financeiros definitivos, consulte o banco de dados.
