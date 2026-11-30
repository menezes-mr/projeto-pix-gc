# Monitoramento

Em Linux, inicie a aplicação com `docker compose up -d --build`. Configure uma senha forte fora do repositório e inicie a stack independente:

```sh
export GRAFANA_ADMIN_PASSWORD='defina-uma-senha-forte'
export GRAFANA_ROOT_URL='http://localhost:13001/'
docker compose -p pix-monitoring -f monitoring/compose.yml up -d
```

Acesse http://localhost:13001 (usuário padrão `admin`) e consulte os alvos em http://localhost:19090/targets. Na VPS, defina `GRAFANA_ROOT_URL` como a URL HTTPS do domínio e configure o proxy existente para encaminhar esse domínio a `127.0.0.1:13001`, incluindo os cabeçalhos Host e X-Forwarded-Proto. Configure DNS e TLS no proxy. A senha inicial só é aplicada na criação do volume Grafana.

A stack usa rede do host Linux; as portas 13001, 19090, 9100 e 9464 precisam estar disponíveis. O backend publica 9464 apenas no localhost. Não exponha as portas de métricas no proxy. Para atualizar, repita o comando `up -d` com as mesmas variáveis. Os volumes persistem após `down`; não use `down -v` se desejar manter os dados. A retenção do Prometheus é de 15 dias.
