# AGENTS.md

Java + Spring Boot service. Example names below (e.g. `OrderService`,
`OrderServiceTest`) are placeholders; replace them with your project's own.

Last verified: 2026-12-15 (stack versions and commands).

## Stack

- Java 25 (LTS), Spring Boot 4.2.
- Build: **Maven** via the wrapper `./mvnw` (use the wrapper, not a global mvn).
- Tests: JUnit Jupiter + Spring Boot Test. Format: Spotless (google-java-format).

## Project Structure

- `src/main/java` — application code (controllers, services, repositories).
- `src/main/resources` — `application.yml`, `db/migration` (Flyway `V*` files).
- `src/test/java` — tests mirroring the main package layout.
- `pom.xml` (or `build.gradle`) — dependencies and build config.

## Setup

```bash
./mvnw -version          # confirm the wrapper + JDK 25
cp .env.example .env     # local config; never commit .env
```

Spring Boot does not read `.env` by itself; `application.yml` imports it with
`spring.config.import: "optional:file:.env[.properties]"`.

## Commands

```bash
./mvnw spring-boot:run                 # run the app locally
./mvnw clean package                   # build the jar (runs tests)
./mvnw test                            # run all tests
./mvnw -Dtest=OrderServiceTest test    # run one test class
./mvnw spotless:apply                  # format
./mvnw spotless:check verify           # format check + full verify
```

> Gradle variant: swap `./mvnw` for `./gradlew`, `package` for `build`,
> and `-Dtest=X test` for `test --tests X`.

## Code style

- Spotless is the source of truth; run `spotless:apply` before committing.
- Constructor injection only (no field `@Autowired`); keep beans stateless.
- Use DTOs at the web boundary; never expose JPA entities directly in responses.

Example — constructor-injected service:

```java
@Service
public class OrderService {
    private final OrderRepository repo;

    public OrderService(OrderRepository repo) {
        this.repo = repo;
    }

    public Order get(long id) {
        return repo.findById(id)
            .orElseThrow(() -> new OrderNotFoundException(id));
    }
}
```

## Testing

- Unit tests under `src/test/java`, mirroring the main package.
- A change is done when `./mvnw spotless:check verify` passes.
- Add a failing test first, then make it pass (TDD).

## Git & PRs

1. Branch from `main`: `git switch -c feat/<short-name>`.
2. Conventional Commits (`feat:`, `fix:`, `chore:`).
3. Before pushing: `./mvnw spotless:check verify`.
4. PR description: one-line summary + the test command you ran.

## Boundaries

- Always: read `.env.example` and `application.yml` for config values.
- Always: edit application code under `src/main/java` and add matching tests.
- Always: add a new Flyway migration under `src/main/resources/db/migration`
  for schema changes.
- Always: fix a failing test by correcting code or the test, not by hiding it.
- Ask first: before changing `pom.xml` dependencies or Spring auto-config.
- Ask first: before editing an already-applied `V*` migration.
- Never: commit secrets, `.env`, or real credentials.
- Never: disable a failing test with `@Disabled` to make the build green.

## More

Optional examples — link only docs that exist in your repo:

- Module/layer boundaries: `docs/architecture.md`.
