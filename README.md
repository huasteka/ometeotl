# Ometeotl

[![GitHub issues](https://img.shields.io/github/issues/huasteka/huitzilopochtli.svg?style=flat-square)](https://github.com/huasteka/huitzilopochtli/issues)

Ometeotl is a [Docker](https://docs.docker.com/desktop/) container orchestration project

## Deploy

To run the whole application and infrastructure, open a terminal and execute:

```sh
docker-compose up --build
```

This will build all the configured services in the `docker-compose.yml` file.

## System

### Zacatzontli

Authentication API

Language: __NodeJS 24__

Framework: __Sails 1.5__

Docker image: [node:24-slim](https://hub.docker.com/_/node)

### Tepoztecatl

Storage management API

Language: __Ruby 4.0__

Framework: __Rails 8.1__

Docker image: [ruby:4.0.10-alpine](https://hub.docker.com/_/ruby)

### Yacatecuhtli

Finance management API

Language: __Java SDK 25__

Framework: __Spring Boot 4.2__

Docker image: [eclipse-temurin:25-jre-alpine](https://hub.docker.com/_/eclipse-temurin)

### Huitzilopochtli

Sales management API

Language: __PHP 8.3__

Framework: __Lumen Framework 11__

Docker image: [php:8.3-fpm-alpine](https://hub.docker.com/_/php)

### Tezcatlipoca

Application UI

Language: __Javascript__

Framework: __Vue 3.5__

Docker image: [node:24-slim](https://hub.docker.com/_/node)

### Pahtecatl

API gateway

Language: __Rust 1.80__

Framework: __Salvo 0.68__

Docker image: [distroless/cc-debian12](https://github.com/GoogleContainerTools/distroless)

### Database

Management System: __PostgreSQL 19__

Docker image: [postgres:19-alpine](https://hub.docker.com/_/postgres)

### Sessions and permissions

Each user has a role. zacatzontli writes what the role allows to Redis, and every API checks it. In Compose,
`john.doe@example.com` is the System Admin and gives the others their roles (`ADMIN_EMAIL`).

Docker image: [redis:8-alpine](https://hub.docker.com/_/redis)

### Message broker

Broker: __RabbitMQ 4.4__, management UI on http://localhost:15672

Docker image: [rabbitmq:4.4-management-alpine](https://hub.docker.com/_/rabbitmq)

## License

Ometeotl is Copyright © 2024 Huasteka.

It is free software, and may be redistributed under the terms specified in the [LICENSE.md](LICENSE.md)
