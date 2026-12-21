# Перенос плагина в другой контейнер

Готовый архив: `/home/node/nikita/Rozhok-session-price-plugin-1.0.0.tar.gz`.

Внутри уже лежит `node_modules` с зависимостью `zod`, поэтому целевому контейнеру не нужен доступ в npm-реестр.

## 1. Скопировать архив в другой контейнер

Если оба контейнера запущены на одном Docker-хосте:

```bash
docker cp /home/node/nikita/Rozhok-session-price-plugin-1.0.0.tar.gz <container>:/tmp/
docker exec <container> mkdir -p /home/node/nikita
docker exec <container> tar -xzf /tmp/Rozhok-session-price-plugin-1.0.0.tar.gz -C /home/node/nikita
```

Если у контейнеров общий volume — просто положи туда архив и распакуй тем же `tar`.

Если контейнер доступен по SSH:

```bash
scp /home/node/nikita/Rozhok-session-price-plugin-1.0.0.tar.gz user@host:/tmp/
ssh user@host 'mkdir -p /home/node/nikita && tar -xzf /tmp/Rozhok-session-price-plugin-1.0.0.tar.gz -C /home/node/nikita'
```

Путь `/home/node/nikita` подставь под домашнюю директорию пользователя DSH в целевом контейнере.

## 2. Установить в DSH

В целевом DSH открой **Plugins → Add plugin → Local directory** и укажи:

```text
/home/node/nikita/Rozhok-session-price-plugin
```

Если в целевом агенте доступен инструмент `plugin_manager`, можно установить так:

```text
plugin_manager action=install_bundle target=/home/node/nikita/Rozhok-session-price-plugin
```

После установки проверь, что плагин появился с названием **Rozhok/ Session price** (в русской локали — **Rozhok/ Цена сеанса**), включён и в профиле применён результат `application: applied`. Открой чат и обнови страницу.

## 3. Требования и ограничения

- Целевой DSH должен соответствовать `engines.dsh: ^0.3.0-rc.4` из `package.json`. На другой версии установка может отказать или плагин может не активироваться.
- Для курса ЦБ нужен исходящий доступ к `https://www.cbr-xml-daily.ru/`. Без него используется встроенный курс (номинал + 3%).
- Сумма за календарный месяц считается по логам всех сеансов в целевом DSH. Первый запрос может занять несколько секунд, потом результат кешируется на минуту.
- Скрытие частей карточки dsh-context сделано CSS-селекторами по классам `dsh-context` (`lc-psec-*`). Если в целевом контейнере стоит другая версия dsh-context, цена и сумма за месяц продолжат работать, но отдельные подписи могут остаться видимыми.
- Если зависимости всё же отсутствуют (например, `node_modules` не попал в архив), выполни внутри каталога плагина:

```bash
pnpm install --prod --ignore-workspace
```
