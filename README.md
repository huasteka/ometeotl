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

Language: __NodeJS 14.21.3__ 

Framework: __Sails 1.4.2__

Docker image: [node:14.21.3-slim](https://hub.docker.com/layers/library/node/14.21.3-slim/images/sha256-21b6dc452bd2c066724bd5be0f7256ef81a068c47de1adead10a2f810557de02)

### Tepoztecatl

Storage management API

Language: __Ruby 2.7.3__ 

Framework: __Rails 6.0.3__

Docker image: [ruby:2.7.3-alpine](https://hub.docker.com/layers/library/ruby/2.7.3-alpine/images/sha256-b8ab2d36410d34e3bfb666f9f76d23ea939a145dc32481c8ef67825e2b132559)

### Yacatecuhtli

Finance management API

Language: __Java SDK 25__

Framework: __Spring Boot 4.2.0__

Docker image: [eclipse-temurin:25-jre-alpine](https://hub.docker.com/_/eclipse-temurin)

### Huitzilopochtli

Sales management API

Language: __PHP 7.4__ 

Framework: __Lumen Framework 6__

Docker image: [php:7.4-fpm-alpine](https://hub.docker.com/layers/library/php/7.4-fpm-alpine/images/sha256-4ca7fd8bea83cb12e43d192531576ca9a6b6a2d995763d3aaaee34f0d643f206)

### Tezcatlipoca

Application UI

Language: __Javascript__

Framework: __Vue 3.2.31__

Docker image: [node:14.21.3-slim](https://hub.docker.com/layers/library/node/14.21.3-slim/images/sha256-21b6dc452bd2c066724bd5be0f7256ef81a068c47de1adead10a2f810557de02)

### Database

Management System: __PostgreSQL 18__

Docker image: [postgres:18-alpine](https://hub.docker.com/_/postgres)

## License

Ometeotl is Copyright © 2024 Huasteka.

It is free software, and may be redistributed under the terms specified in the [LICENSE.md](LICENSE.md)
