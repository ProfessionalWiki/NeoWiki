# NeoWiki extension dev environment.
# Single entry point for both the Docker dev stack and developer tooling.
# Issue #120.

# The variables this Makefile derives below, and what the user's environment set them to, captured before .env and
# the derivations change them: upgrade's handoff passes these values on to a new make.
DERIVED_VARIABLES := COMPOSE_PROFILES MARIADB_HOST MARIADB_PORT NEO4J_HOST OXIGRAPH_URL QLEVER_URL MW_SMTP_HOST
USER_ENVIRONMENT := $(foreach v,$(DERIVED_VARIABLES),$(if $(filter environment%,$(origin $(v))),$(v)='$(subst ','\'',$(value $(v)))'))

# Bootstrap a local .env from .env.dist on first run.
ifeq ($(wildcard Docker/.env),)
$(shell cp Docker/.env.dist Docker/.env)
endif

# Docker/docker-compose.yml mounts this file, and Docker would mount a directory in place of a missing one.
ifeq ($(wildcard Docker/LocalSettings.local.php),)
$(shell touch Docker/LocalSettings.local.php)
endif

include Docker/.env
export

# Blank counts as unset, so a value resolves the same way here as through docker-compose.yml's
# ${VAR:-default} and SettingsTemplate.php's ?:. ?= would keep a blank and hand install.php a
# hostless ":3306"; override is what makes that hold for `make MARIADB_HOST= ...` too, since a
# command-line assignment otherwise outranks this one.
override MARIADB_HOST := $(or $(strip $(MARIADB_HOST)),db)
override MARIADB_PORT := $(or $(strip $(MARIADB_PORT)),3306)

# ---- Project namespace and ports ---------------------------------------------

# Derive a unique project name from the extension directory.
# Main checkout: mediawiki/extensions/NeoWiki/            -> neowiki-neowiki
# Worktree:      mediawiki/extensions/NeoWiki-feature-x/  -> neowiki-neowiki-feature-x
# Characters compose rejects in a project name, such as dots, become hyphens.
# A copy without .git, such as an unpacked release archive, always gets neowiki: its directory,
# such as NeoWiki-0.1.0/, changes with each version, and a new name starts a new stack on empty
# volumes. No checkout derives that name, so an archive never lands on a dev stack's volumes.
ifeq ($(wildcard .git),)
PROJECT_NAME := neowiki
else
PROJECT_NAME := $(shell echo "neowiki-$(notdir $(CURDIR))" | tr A-Z a-z | tr -c 'a-z0-9_\n-' -)
endif

PORT_RANGE_START := 8484
PORT_RANGE_END := 8499

# ---- Optional-service selection (services=) ----------------------------------

# `make dev services=node,neo` runs only the named optional services, `services=none` none and
# `services=default` the default set below; see Docker/README.md. COMPOSE_PROFILES is unioned in.
# The goals that start a stack save both in Docker/.env for later runs, and a stack with nothing
# saved keeps what its containers run.
OPTIONAL_SERVICES := node qlever neo oxigraph mailcatcher
DEFAULT_SERVICES := node qlever mailcatcher
STARTING_GOALS := up demo upgrade dev dev-tools

comma := ,
empty :=
space := $(empty) $(empty)

SERVICES_GIVEN := $(filter-out undefined,$(origin services))$(strip $(NEOWIKI_SERVICES))
PROFILES_GIVEN := $(filter-out undefined,$(origin COMPOSE_PROFILES))$(strip $(NEOWIKI_PROFILES))

# Only for the goals that need it, so the others run no docker command.
ifneq ($(filter $(STARTING_GOALS) print-services,$(MAKECMDGOALS)),)
ifeq ($(and $(SERVICES_GIVEN),$(PROFILES_GIVEN)),)
STACK_SERVICES := $(shell docker ps -a --filter label=com.docker.compose.project=$(PROJECT_NAME) \
	--filter label=com.docker.compose.oneoff=False --format '{{.Label "com.docker.compose.service"}}' 2>/dev/null)
endif
endif

ifneq ($(origin services),undefined)
REQUESTED_SERVICES := $(strip $(services))
else ifneq ($(strip $(NEOWIKI_SERVICES)),)
REQUESTED_SERVICES := $(strip $(NEOWIKI_SERVICES))
else ifneq ($(STACK_SERVICES),)
REQUESTED_SERVICES := $(or $(subst $(space),$(comma),$(sort $(filter $(OPTIONAL_SERVICES),$(STACK_SERVICES)))),none)
else
REQUESTED_SERVICES := default
endif

ifeq ($(REQUESTED_SERVICES),default)
SELECTED_SERVICES := $(DEFAULT_SERVICES)
SAVED_SERVICES := default
else ifeq ($(REQUESTED_SERVICES),none)
SELECTED_SERVICES :=
SAVED_SERVICES := none
else
SELECTED_SERVICES := $(strip $(subst $(comma),$(space),$(REQUESTED_SERVICES)))
SAVED_SERVICES := $(or $(subst $(space),$(comma),$(SELECTED_SERVICES)),none)
UNKNOWN_SERVICES := $(filter-out $(OPTIONAL_SERVICES),$(SELECTED_SERVICES))
ifneq ($(UNKNOWN_SERVICES),)
$(error Unknown services '$(UNKNOWN_SERVICES)'. Valid: $(subst $(space),$(comma),$(OPTIONAL_SERVICES)), none, or default)
endif
endif

# The caddy service only runs under the server profile.
ifneq ($(origin COMPOSE_PROFILES),undefined)
REQUESTED_PROFILES := $(COMPOSE_PROFILES)
else ifneq ($(strip $(NEOWIKI_PROFILES)),)
REQUESTED_PROFILES := $(NEOWIKI_PROFILES)
else ifneq ($(filter caddy,$(STACK_SERVICES)),)
REQUESTED_PROFILES := server
endif

# Captured before COMPOSE_PROFILES is overridden below.
USER_PROFILES := $(filter-out none,$(strip $(subst $(comma),$(space),$(REQUESTED_PROFILES))))
SAVED_PROFILES := $(or $(subst $(space),$(comma),$(USER_PROFILES)),none)

# The union drives every compose invocation via the global `export` above. Defined before the
# derived values below, which filter against it.
ACTIVE_PROFILES := $(sort $(USER_PROFILES) $(SELECTED_SERVICES))
COMPOSE_PROFILES := $(subst $(space),$(comma),$(strip $(ACTIVE_PROFILES)))

# Optional services outside the desired state, stopped by the dev targets so a
# rerun with a smaller selection downgrades a running stack. Never contains
# anything a user-supplied COMPOSE_PROFILES asked for (ACTIVE_PROFILES includes it).
DESELECTED_SERVICES := $(filter-out $(ACTIVE_PROFILES),$(OPTIONAL_SERVICES))

# Wiki-side config follows the selection. Empty means "disabled" to
# Docker/SettingsTemplate.php; unset means "use the default". Values already
# present (environment or Docker/.env) always win.
ifeq ($(origin OXIGRAPH_URL),undefined)
ifeq ($(filter oxigraph,$(ACTIVE_PROFILES)),)
OXIGRAPH_URL :=
else
OXIGRAPH_URL := http://oxigraph:7878
endif
endif

ifeq ($(origin QLEVER_URL),undefined)
ifeq ($(filter qlever,$(ACTIVE_PROFILES)),)
QLEVER_URL :=
else
QLEVER_URL := http://qlever:7019/
endif
endif

# An address, so blank counts as unset, as for MARIADB_HOST above. A host outside this stack enables
# Neo4j without the neo service.
ifeq ($(strip $(NEO4J_HOST)),)
override NEO4J_HOST := $(if $(filter neo,$(ACTIVE_PROFILES)),neo)
endif

ifeq ($(origin MW_SMTP_HOST),undefined)
ifeq ($(filter mailcatcher,$(ACTIVE_PROFILES)),)
MW_SMTP_HOST :=
endif
endif

# ---- Demo image --------------------------------------------------------------

# A version tag's commit names its image in Docker/image-tag, which scripts/tag-release.sh writes and master never
# holds. Without that file, a git checkout runs master's image, and a copy without .git, such as master's "Download
# ZIP", runs none, which _require-image-tag refuses. Blank counts as unset, as for MARIADB_HOST above, and a set value
# loses the spaces an inline comment in Docker/.env leaves behind it.
DEMO_IMAGE := ghcr.io/professionalwiki/neowiki
ifeq ($(strip $(NEOWIKI_IMAGE_TAG)),)
override NEOWIKI_IMAGE_TAG := $(strip $(or $(shell cat Docker/image-tag 2>/dev/null),$(if $(wildcard .git),master)))
else
override NEOWIKI_IMAGE_TAG := $(strip $(NEOWIKI_IMAGE_TAG))
endif

# ---- Compose invocations -----------------------------------------------------

DC := docker compose -p $(PROJECT_NAME) -f Docker/docker-compose.yml
DC_DEV := $(DC) -f Docker/docker-compose.dev.yml
DC_TOOLS := $(DC_DEV) -f Docker/docker-compose.tools.yml
# The `test` profile holds the test-only backends: test_neo, test_qlever and test_oxigraph.
# The selection's profiles are passed explicitly (not just via the exported COMPOSE_PROFILES
# env var): this compose version lets a --profile CLI flag override rather than union with the
# env var, which would otherwise drop the selected optional services from $(DC_TEST) invocations.
DC_TEST := $(DC_DEV) --profile test $(foreach p,$(ACTIVE_PROFILES),--profile $(p))
# Teardown has to see every service, including the profile-gated `oxigraph` and `caddy`. With no
# profile active Compose leaves those out of the plan entirely, so the container survives `down`
# and the project network then fails to go with it. They are not orphans either — they are declared
# in the file Compose was given — so --remove-orphans does not reach them. `--profile '*'` enables
# every profile, which for a teardown is exactly the intent.
DC_ALL := $(DC) --profile '*'
DC_DEV_ALL := $(DC_DEV) --profile '*'

# Detect the engine from what `docker` actually is (its version string), not from
# whether a `podman` binary happens to exist: a stray podman binary alongside real
# Docker must not flip this, or exec would run as container-root and write
# root-owned files into bind mounts. `docker --version` is daemon-independent, so it
# is safe to evaluate on every make invocation (unlike `docker info`).
IS_PODMAN := $(shell docker --version 2>/dev/null | grep -qi podman && echo 1 || echo 0)
ifeq ($(IS_PODMAN),1)
	# Rootless Podman maps container-root to the host user, so bind-mount writes
	# already land with host ownership. Forcing --user would map into the subuid range.
	EXEC_USER :=
	# The node sidecar runs as container-root, which Podman remaps to the host user.
	NODE_USER := 0:0
else
	# Rootful Docker does no UID remap: run exec as the host uid:gid so files written
	# into bind mounts are owned by the host user, not root.
	EXEC_USER := --user $(shell id -u):$(shell id -g)
	# The node sidecar is a long-running service, so its user is set at compose-up
	# time (not via exec): run it as the host uid:gid so node_modules/ and dist/ are
	# host-owned, matching EXEC_USER. Otherwise the host-user TS targets cannot write
	# them. Exported so `docker compose` interpolates ${NODE_USER} in the dev compose.
	NODE_USER := $(shell id -u):$(shell id -g)
endif
export NODE_USER

EXEC_MW := $(DC) exec -T $(EXEC_USER) mediawiki
EXEC_MW_ROOT := $(DC) exec -T mediawiki
EXEC_NODE := $(DC_DEV) exec -T $(EXEC_USER) -e npm_config_cache=/tmp/.npm node

# Detect when this Makefile is invoked from inside the mediawiki container.
# Inside the container, PHP/composer are local; outside, they are reached via exec.
INSIDE_CONTAINER := $(shell ([ -f /.dockerenv ] || [ -f /run/.containerenv ]) && echo 1 || echo 0)

# ---- Help --------------------------------------------------------------------

.PHONY: help
help:
	@awk 'BEGIN {FS = ":.*##"; printf "Targets:\n"} /^[a-zA-Z_-]+:.*?##/ { printf "  %-22s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

# ---- Lifecycle (host only) ---------------------------------------------------

.PHONY: up pull demo upgrade dev dev-tools _dev-tools-impl down remove logs ps print-services bash _preflight doctor
.PHONY: _require-image-tag _require-matching-image _save-selection

# Fail fast on a broken Docker runtime (Docker or Compose missing, daemon down or
# denied) before the lifecycle targets do expensive work. Source: Docker/scripts/preflight.sh.
_preflight:
	@./Docker/scripts/preflight.sh

doctor: ## Diagnose dev-environment prerequisites (Docker runtime)
	@PREFLIGHT_VERBOSE=1 ./Docker/scripts/preflight.sh

# Empty would fall through to docker-compose.yml's latest default: the newest release, whatever
# version this copy holds. Only the targets that pull, run or build the image depend on this, so
# down, logs and remove still work.
_require-image-tag:
	$(if $(NEOWIKI_IMAGE_TAG),,$(error This copy names no demo image: get a release from https://github.com/ProfessionalWiki/NeoWiki/releases/latest, or set NEOWIKI_IMAGE_TAG))

# up and demo run no migration, so they refuse a stack whose mediawiki container runs another image
# than the one they would start, as after checking out another version or pulling a newer master;
# upgrade moves it and migrates. Images are compared by ID, since a tag can move. Containers that
# `docker compose run` leaves behind do not count.
_require-matching-image:
	@container="$$(docker ps -a -q --filter label=com.docker.compose.project=$(PROJECT_NAME) \
		--filter label=com.docker.compose.service=mediawiki --filter label=com.docker.compose.oneoff=False)"; \
	wanted="$(DEMO_IMAGE):$$NEOWIKI_IMAGE_TAG"; \
	if [ -n "$$container" ] && \
		[ "$$(docker inspect -f '{{.Image}}' $$container)" != "$$(docker image inspect -f '{{.Id}}' "$$wanted" 2>/dev/null)" ]; then \
		echo "This stack's mediawiki container does not run $$wanted. make upgrade moves a demo stack to it and migrates; make dev restarts a dev stack." >&2; \
		exit 1; \
	fi

up: _require-image-tag _preflight _require-matching-image _save-selection ## Bring up try-it-out stack (prebuilt image)
	$(DC) up -d

pull: _require-image-tag _preflight ## Pull this checkout's prebuilt demo image
	$(DC) pull

demo: _require-image-tag _preflight _save-selection ## One-command demo: pull image, start stack, install + seed (idempotent)
	$(DC) pull
	@$(MAKE) --no-print-directory _require-matching-image
	$(DC) up -d
	@$(MAKE) --no-print-directory _wait-mw
	@$(MAKE) --no-print-directory _first-run-seed-demo
	@echo ""
	@echo "Demo wiki ready at: http://localhost:$$MW_SERVER_PORT"
	@echo "Log in as AdminName (password: $$MW_ADMIN_PASSWORD)."

# version=X first moves this copy to release X (Docker/scripts/move-to-version.sh), then hands the upgrade to a new
# make, since this one read the old copy's Makefile and Docker/image-tag. The global `export` would hand that make
# every variable this one defined, as if the user had set it, so the handoff unsets all but make's own and passes on
# the user's values of the derived ones. It clears version and NEOWIKI_IMAGE_TAG, which MAKEFLAGS would carry along
# with services=.
ifeq ($(strip $(version)),)
upgrade: _require-image-tag _preflight _save-selection ## Move the demo stack to this checkout's image, or with version=X (or latest) to release X: pull, restart, migrate, rebuild the graph
	$(DC) pull
	$(DC) up -d
	@$(MAKE) --no-print-directory _wait-mw
	@$(MAKE) --no-print-directory _wipe-unreadable-qlever-index
	@$(MAKE) --no-print-directory update-dot-php
	@$(MAKE) --no-print-directory rebuild-graph-databases
	@echo ""
	@echo "Upgrade complete: http://localhost:$$MW_SERVER_PORT"
else
DEFINED_HERE = $(filter-out .% MAKEFLAGS GNUMAKEFLAGS SHELL,$(foreach v,$(.VARIABLES),$(if $(filter file override,$(origin $(v))),$(v))))

upgrade: _preflight
	@./Docker/scripts/move-to-version.sh "$(version)"
	@env $(addprefix -u ,$(DEFINED_HERE)) $(USER_ENVIRONMENT) $(MAKE) --no-print-directory upgrade version= NEOWIKI_IMAGE_TAG=
endif

dev: _preflight bootstrap ensure-port _save-selection ## Bring up dev stack (build image, install, seed, wait for health)
	@$(MAKE) --no-print-directory _dev-impl

dev-tools: _preflight bootstrap ensure-port _save-selection ## Like 'dev' but also exposes the graph store ports to host
	@$(MAKE) --no-print-directory _dev-tools-impl

_dev-tools-impl:
	@$(MAKE) --no-print-directory _stop-deselected
	$(DC_TOOLS) up -d --build
	@$(MAKE) --no-print-directory _ensure-frontend-bundle
	@$(MAKE) --no-print-directory _wait-mw
	@$(MAKE) --no-print-directory _first-run-seed
	@$(MAKE) --no-print-directory _reset-unreadable-qlever-index
	@echo ""
	@echo "Dev wiki ready at:    http://localhost:$$MW_SERVER_PORT"
	@# The tools overlay maps a port for each graph store, but each store only runs when its
	@# own profile is on (see Docker/docker-compose.yml), so only then is there a URL. Compose
	@# trims whitespace around profile names ("test, oxigraph" activates both), so strip it
	@# here as well or a URL goes missing for a stack that did start the service.
	@profiles=$$(printf '%s' "$$COMPOSE_PROFILES" | tr -d '[:space:]'); \
	case ",$$profiles," in \
		*,qlever,*) echo "QLever SPARQL:        http://localhost:$${QLEVER_PORT:-7019}/";; \
	esac; \
	case ",$$profiles," in \
		*,neo,*) echo "Neo4j Browser:        http://localhost:$${NEO_BROWSER_PORT:-7474}"; \
			echo "Neo4j Bolt endpoint:  bolt://localhost:$${NEO_BOLT_PORT:-7687}";; \
	esac; \
	case ",$$profiles," in \
		*,oxigraph,*) echo "Oxigraph SPARQL:      http://localhost:$${OXIGRAPH_PORT:-7878}/query";; \
	esac
	@echo "Project:              $(PROJECT_NAME)"

# ---- Bootstrap (one-time, idempotent) ----------------------------------------

# Populates the gitignored prerequisite that the build context needs:
# Docker/mediawiki/, a vendored MediaWiki core checkout.
#
# Only the bundled extensions/skins that Docker/SettingsTemplate.php loads are
# fetched as submodules, not MediaWiki's full bundle, to keep the clone fast and
# small. When you wfLoadExtension/wfLoadSkin something new there, add its
# submodule to the list below.
.PHONY: bootstrap
bootstrap: ## Clone MW core into Docker/mediawiki/ (idempotent)
	@if [ ! -d Docker/mediawiki/.git ]; then \
		echo "Cloning MediaWiki $${MW_BRANCH:-REL1_43} into Docker/mediawiki/..."; \
		git clone --depth 1 \
			--branch "$${MW_BRANCH:-REL1_43}" \
			"$${MW_GIT_URL:-https://github.com/wikimedia/mediawiki}" \
			Docker/mediawiki; \
		echo "Fetching the bundled extensions/skins NeoWiki loads..."; \
		git -C Docker/mediawiki submodule update --init --recursive --depth 1 \
			extensions/CodeEditor \
			extensions/ParserFunctions \
			extensions/Scribunto \
			extensions/SyntaxHighlight_GeSHi \
			extensions/VisualEditor \
			extensions/WikiEditor \
			skins/MonoBook \
			skins/Timeless \
			skins/Vector; \
	fi

_dev-impl:
	@$(MAKE) --no-print-directory _stop-deselected
	$(DC_DEV) up -d --build
	@$(MAKE) --no-print-directory _ensure-frontend-bundle
	@$(MAKE) --no-print-directory _wait-mw
	@$(MAKE) --no-print-directory _first-run-seed
	@$(MAKE) --no-print-directory _reset-unreadable-qlever-index
	@echo ""
	@echo "Dev wiki ready at: http://localhost:$$MW_SERVER_PORT"
	@echo "Project:           $(PROJECT_NAME)"

_save-selection:
	@./Docker/scripts/save-selection.sh "$(SAVED_SERVICES)" "$(SAVED_PROFILES)"

# Downgrade a running stack to the current selection. `stop`, not `down`: the
# containers and volumes stay for a cheap restart when reselected.
.PHONY: _stop-deselected
_stop-deselected:
ifneq ($(DESELECTED_SERVICES),)
	@$(DC_DEV_ALL) stop $(DESELECTED_SERVICES)
endif

# A stack without the node watcher still needs a built frontend: dist/ is
# gitignored and only node builds it. One-shot build in a throwaway container;
# a stale bundle after git pull is refreshed via make ts-build.
.PHONY: _ensure-frontend-bundle
_ensure-frontend-bundle:
ifeq ($(filter node,$(ACTIVE_PROFILES)),)
	@files=$$(grep -ho 'resources/ext\.neowiki/dist/[^"]*' extension*.json); \
	if [ -z "$$files" ] || ! ls $$files >/dev/null 2>&1; then \
		echo "No frontend bundle and no node watcher selected; building once..."; \
		$(DC_DEV) run --rm node sh -c 'npm install && npm run build' < /dev/null; \
	fi
endif

down: ## Stop and remove containers (preserves volumes)
	$(DC_ALL) down --remove-orphans

remove: ## Stop and remove containers AND volumes (deletes all data)
	$(DC_ALL) down --volumes --remove-orphans

logs: ## Tail logs from all services
	$(DC_DEV) logs -f

ps: ## Show service status
	$(DC_TEST) ps

print-services: ## Show the optional-service selection, resulting profiles and graph store addresses
	@echo "selected:   $(SELECTED_SERVICES)"
	@echo "deselected: $(DESELECTED_SERVICES)"
	@echo "profiles:   $(COMPOSE_PROFILES)"
	@echo "OXIGRAPH_URL: $(OXIGRAPH_URL)"
	@echo "NEO4J_HOST:   $(NEO4J_HOST)"
	@echo "QLEVER_URL:   $(QLEVER_URL)"

bash: ## Shell into the mediawiki container
	$(DC_DEV) exec mediawiki bash

# ---- Port allocation ---------------------------------------------------------

# Allocate host ports into Docker/.env.
# Precedence: port=<flag> > existing .env value (reused if still free) > range scan.
# Skipped when our compose stack is already up, so re-running `make dev` does not
# trigger a port change and force-recreate the running mediawiki container.
.PHONY: ensure-port
ensure-port:
ifdef port
	@./Docker/scripts/set-port.sh $(port)
else
	@if $(DC_DEV) ps -q mediawiki 2>/dev/null | grep -q .; then \
		echo "Stack already up; reusing MW_SERVER_PORT=$$MW_SERVER_PORT MAILCATCHER_PORT=$$MAILCATCHER_PORT"; \
	else \
		./Docker/scripts/set-port.sh ""; \
	fi
endif

# ---- Shell-script tests ------------------------------------------------------

# Runs the bash test suites for Docker/scripts/ and scripts/. Requires python3
# and ssh-keygen on the host; does not need docker. Kept out of the default
# PHP/TS test targets so the host can opt in.
.PHONY: test-scripts
test-scripts: ## Run shell-script tests (set-port.sh, preflight.sh, etc.)
	@./Docker/tests/test-set-port.sh
	@./Docker/tests/test-preflight.sh
	@./Docker/tests/test-services.sh
	@./Docker/tests/test-saved-selection.sh
	@./Docker/tests/test-image-tag.sh
	@./Docker/tests/test-qlever-index.sh
	@./Docker/tests/test-move-to-version.sh
	@./scripts/tests/test-tag-release.sh

# ---- Browser tests -----------------------------------------------------------

# Runs Playwright on the host against the dev wiki. Requires Node on the host.
.PHONY: browser-test
browser-test: ## Run the browser tests against the dev wiki (use filter=X for matching tests)
	cd tests/e2e && npm ci --no-audit --no-fund && npx playwright install chromium
	cd tests/e2e && MW_SCRIPT_PATH=/w MEDIAWIKI_USER=AdminName MEDIAWIKI_PASSWORD=$(MW_ADMIN_PASSWORD) \
		npx playwright test $(if $(filter),--grep "$(filter)")

# ---- Health gate -------------------------------------------------------------

.PHONY: _wait-mw
_wait-mw:
	@echo "Waiting for MediaWiki to be reachable on port $$MW_SERVER_PORT..."
	@for i in $$(seq 1 90); do \
		if curl -sSo /dev/null "http://localhost:$$MW_SERVER_PORT/" 2>/dev/null; then \
			echo "Reachable."; exit 0; \
		fi; \
		sleep 1; \
	done; \
	echo "Timed out waiting for MediaWiki." >&2; exit 1

# ---- First-run seed ----------------------------------------------------------

# Idempotent: skips if the database already has a wiki installed. The probe has to ask the same
# server install-db writes to, or pointing MARIADB_HOST at an installed wiki reinstalls over it on
# every run. It asks from the db container because that is where a mariadb client exists.
# A failed demo page must not stop a fresh stack from coming up, and the import lists the failures itself.
.PHONY: _first-run-seed
_first-run-seed:
	@if $(DC_DEV) exec -T db sh -c "mariadb -h $$MARIADB_HOST -P $$MARIADB_PORT -u $$MARIADB_USER -p$$MARIADB_PASSWORD $$MARIADB_DATABASE -e 'SELECT 1 FROM page LIMIT 1' 2>/dev/null" >/dev/null 2>&1; then \
		echo "Wiki already initialized; skipping install-db."; \
	else \
		$(MAKE) --no-print-directory install-db || exit 1; \
		$(MAKE) --no-print-directory composer-install; \
		$(MAKE) --no-print-directory import-demo-data || true; \
	fi
	@# TS install/build are handled by the node sidecar on startup (npm install && npm run build:watch).

# Demo variant of the seed: no dev-only steps (composer install). Uses
# $(DC) since the demo stack has no dev overlay. Like _first-run-seed, it is idempotent and carries on past
# failed demo pages.
.PHONY: _first-run-seed-demo
_first-run-seed-demo:
	@if $(DC) exec -T db sh -c "mariadb -h $$MARIADB_HOST -P $$MARIADB_PORT -u $$MARIADB_USER -p$$MARIADB_PASSWORD $$MARIADB_DATABASE -e 'SELECT 1 FROM page LIMIT 1' 2>/dev/null" >/dev/null 2>&1; then \
		echo "Wiki already initialized; skipping install."; \
	else \
		$(MAKE) --no-print-directory install-db || exit 1; \
		$(MAKE) --no-print-directory import-demo-data || true; \
	fi

# ---- DB and Neo4j init -------------------------------------------------------

.PHONY: install-db test-backends test-backends-stop

# --dbserver must match MARIADB_HOST: a literal here installs the schema on a different server
# than SettingsTemplate.php points the wiki at.
#
# The Main Page is saved with OXIGRAPH_URL and QLEVER_URL empty, which leaves the stack's SPARQL
# stores unconfigured: their EDM projection has no Mapping page until the demo data is imported, and
# a save before then logs an unknown-projection error.
install-db:
	$(EXEC_MW_ROOT) mv LocalSettings.php __LocalSettings.php
	$(EXEC_MW_ROOT) \
		php maintenance/install.php --dbuser $(MARIADB_USER) --dbpass $(MARIADB_PASSWORD) \
			--dbname $(MARIADB_DATABASE) --dbserver $(MARIADB_HOST):$(MARIADB_PORT) --lang en \
			--pass $(MW_ADMIN_PASSWORD) \
			--server $(MW_SERVER) \
			SiteName AdminName
	$(EXEC_MW_ROOT) rm LocalSettings.php
	$(EXEC_MW_ROOT) mv __LocalSettings.php LocalSettings.php
	$(EXEC_MW_ROOT) php maintenance/run.php update --quick
	echo '{{subst:int:neowiki-main-page-text}}' | $(EXEC_MW_ROOT) env OXIGRAPH_URL= QLEVER_URL= \
		php maintenance/run.php edit --user 'MediaWiki default' --summary 'NeoWiki starter page' 'Main Page'

# Runs before every PHP test target.
#
# The already-running check is a speed optimization, not a correctness requirement: without it
# every `make phpunit filter=X` would pay a few seconds for the compose up.
#
# Inside the mediawiki container there is no compose to drive, so it can only report that the
# backends are missing.
test-backends: ## Start the test-only backends (the PHP test targets do this for you)
ifeq ($(INSIDE_CONTAINER),1)
	@if ! /wait-for-it.sh test_neo:7689 -t 1 >/dev/null 2>&1 \
		|| ! /wait-for-it.sh test_qlever:7019 -t 1 >/dev/null 2>&1 \
		|| ! /wait-for-it.sh test_oxigraph:7878 -t 1 >/dev/null 2>&1; then \
		echo "The test-only backends are not running. Start them on the host with" >&2; \
		echo "'make test-backends', or run the PHP test targets from the host." >&2; \
		exit 1; \
	fi
else
	@if [ "$$(docker ps --filter label=com.docker.compose.project=$(PROJECT_NAME) \
			--format '{{.Label "com.docker.compose.service"}}' \
			| grep -cE '^(test_neo|test_qlever|test_oxigraph)$$')" = "3" ]; then \
		exit 0; \
	fi; \
	$(DC_TEST) up -d test_neo test_qlever test_oxigraph; \
	$(EXEC_MW_ROOT) bash -c '/wait-for-it.sh test_neo:7689 -t 60 && /wait-for-it.sh test_qlever:7019 -t 120 \
		&& /wait-for-it.sh test_oxigraph:7878 -t 120'
endif

test-backends-stop: ## Stop the test-only backends (make phpunit restarts them on demand)
	$(DC_TEST) stop test_neo test_qlever test_oxigraph

# ---- Composer ----------------------------------------------------------------

.PHONY: composer-install composer-update

composer-install: ## Install composer deps for NeoWiki
ifeq ($(INSIDE_CONTAINER),1)
	composer install --optimize-autoloader
else
	$(DC_DEV) exec -T -e HOME=/tmp -e COMPOSER_HOME=/tmp/composer $(EXEC_USER) mediawiki \
		bash -c 'cd extensions/NeoWiki && make composer-install' < /dev/null
endif

composer-update: ## Update composer deps for NeoWiki
ifeq ($(INSIDE_CONTAINER),1)
	composer update
else
	$(DC_DEV) exec -T -e HOME=/tmp -e COMPOSER_HOME=/tmp/composer $(EXEC_USER) mediawiki \
		bash -c 'cd extensions/NeoWiki && make composer-update' < /dev/null
endif

# ---- PHP code quality (dual-mode: works inside or outside container) ---------

.PHONY: phpunit perf dbschema phpcs stan psalm cs ci test stan-baseline psalm-baseline

ci: test cs ## Run all PHP CI checks
test: phpunit ## Run PHP test suite

cs: phpcs stan ## Run code style checks (phpcs + phpstan)

phpunit: test-backends ## Run PHPUnit (use filter=X for a single test)
ifeq ($(INSIDE_CONTAINER),1)
ifdef filter
	composer phpunit -- --filter $(filter) < /dev/null
else
	composer phpunit < /dev/null
endif
else
ifdef filter
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make phpunit filter=$(filter)' < /dev/null
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make phpunit' < /dev/null
endif
endif

perf: test-backends ## Run performance test group
ifeq ($(INSIDE_CONTAINER),1)
	composer phpunit -- --group Performance < /dev/null
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make perf' < /dev/null
endif

dbschema: ## Regenerate the per-DBMS SQL from the abstract schema in sql/
ifeq ($(INSIDE_CONTAINER),1)
	composer dbschema < /dev/null
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make dbschema' < /dev/null
endif

phpcs:
ifeq ($(INSIDE_CONTAINER),1)
	vendor/bin/phpcs -p -s --standard=$$(pwd)/phpcs.xml < /dev/null
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make phpcs' < /dev/null
endif

stan:
ifeq ($(INSIDE_CONTAINER),1)
	vendor/bin/phpstan analyse --configuration=phpstan.neon --memory-limit=2G < /dev/null
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make stan' < /dev/null
endif

stan-baseline:
ifeq ($(INSIDE_CONTAINER),1)
	vendor/bin/phpstan analyse --configuration=phpstan.neon --memory-limit=2G --generate-baseline < /dev/null
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make stan-baseline' < /dev/null
endif

psalm:
ifeq ($(INSIDE_CONTAINER),1)
	vendor/bin/psalm --config=psalm.xml --no-diff < /dev/null
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make psalm' < /dev/null
endif

psalm-baseline:
ifeq ($(INSIDE_CONTAINER),1)
	vendor/bin/psalm --config=psalm.xml --set-baseline=psalm-baseline.xml < /dev/null
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make psalm-baseline' < /dev/null
endif

# ---- TypeScript (always runs in the node sidecar) ----------------------------

# The node sidecar runs `npm install && npm run build:watch` on startup. Targets
# that depend on node_modules being populated should depend on _wait-node so the
# first invocation after `make dev` does not race the sidecar's initial install.
# Naming the service explicitly also starts it on stacks where the `node` profile
# is not selected.
.PHONY: _wait-node
_wait-node:
	@$(DC_DEV) up -d node
	@for i in $$(seq 1 60); do \
		if [ -f resources/ext.neowiki/node_modules/.package-lock.json ]; then \
			exit 0; \
		fi; \
		sleep 1; \
	done; \
	echo "Timed out waiting for node_modules; the node sidecar may not have started." >&2; exit 1

.PHONY: ts-install ts-update ts-build ts-build-watch ts-test ts-test-watch ts-coverage ts-lint ts-ci tsci

tsci: ts-ci ## Run TS test + build + lint
ts-ci:
	$(MAKE) --no-print-directory ts-test
	$(MAKE) --no-print-directory ts-build
	$(MAKE) --no-print-directory ts-lint

ts-install: _wait-node ## npm install for NeoWiki frontend
	$(EXEC_NODE) sh -c 'cd /workspace/resources/ext.neowiki && npm install' < /dev/null

ts-update: _wait-node ## npm update for NeoWiki frontend
	$(EXEC_NODE) sh -c 'cd /workspace/resources/ext.neowiki && npm update' < /dev/null

ts-build: _wait-node ## Build TS bundle (one-shot; the watcher runs as a sidecar)
	$(EXEC_NODE) sh -c 'cd /workspace/resources/ext.neowiki && npm run build' < /dev/null

ts-build-watch: _wait-node ## Run the TS build watcher one-shot (the node sidecar already runs this)
	$(EXEC_NODE) sh -c 'cd /workspace/resources/ext.neowiki && npm run build:watch' < /dev/null

ts-test: _wait-node ## Run vitest (use filter=X for a single test)
ifdef filter
	$(EXEC_NODE) sh -c 'cd /workspace/resources/ext.neowiki && npm run test -- $(filter)' < /dev/null
else
	$(EXEC_NODE) sh -c 'cd /workspace/resources/ext.neowiki && npm run test' < /dev/null
endif

ts-test-watch: _wait-node ## Run vitest in watch mode
	$(EXEC_NODE) sh -c 'cd /workspace/resources/ext.neowiki && npm run test:watch' < /dev/null

ts-coverage: _wait-node ## TS test coverage report
	$(EXEC_NODE) sh -c 'cd /workspace/resources/ext.neowiki && npm run coverage' < /dev/null

ts-lint: _wait-node ## Run TS linter
	$(EXEC_NODE) sh -c 'cd /workspace/resources/ext.neowiki && npm run lint' < /dev/null

# ---- Maintenance -------------------------------------------------------------

.PHONY: reset import-demo-data rebuild-graph-databases update-dot-php smoke-test

# Wipe and reseed the dev stack. The teardown (make remove) is stack-agnostic —
# --remove-orphans reaps the dev sidecars too — while the up must be the dev
# variant, since reset rebuilds the dev stack.
reset: ## Wipe the stack's volumes and reseed demo data (recreates the dev stack)
	$(MAKE) --no-print-directory remove
	$(DC_DEV) up -d
	@$(MAKE) --no-print-directory _wait-mw
	$(MAKE) --no-print-directory install-db
	$(MAKE) --no-print-directory import-demo-data

import-demo-data: ## Import the NeoWiki demo subjects
	$(EXEC_MW_ROOT) php maintenance/run.php NeoWiki:ImportDemoData

rebuild-graph-databases: ## Rebuild every configured backend's projection from MariaDB
	$(EXEC_MW_ROOT) php maintenance/run.php NeoWiki:RebuildGraphDatabases

update-dot-php: ## Run MW maintenance/update.php
	$(EXEC_MW_ROOT) php maintenance/run.php update --quick

# A QLever build cannot read an index that a build from before an index format change wrote, and then
# exits on every start. QLever's upgrade-index refuses an index holding persisted updates, which every
# saved page leaves, so these targets wipe the index instead. That loses nothing once the wiki refills
# it: the store holds only a copy of the wiki's data.
.PHONY: reset-qlever _wipe-qlever-index _wipe-unreadable-qlever-index _reset-unreadable-qlever-index

reset-qlever: ## Wipe QLever's index and refill it from the wiki
	@$(MAKE) --no-print-directory _wipe-qlever-index
	@$(MAKE) --no-print-directory rebuild-graph-databases

# Without a qlever container, as after make down, start could not bring QLever back to be refilled.
# Without COMPOSE_IGNORE_ORPHANS, the run calls the dev stack's own services, such as node, orphans
# and suggests --remove-orphans, which would delete them.
_wipe-qlever-index:
	@$(DC) ps -a -q qlever | grep -q . \
		|| { echo "This stack has no QLever container: start the stack before wiping QLever's index." >&2; exit 1; }
	$(DC) stop qlever
	COMPOSE_IGNORE_ORPHANS=1 $(DC) run --rm --no-deps -T --entrypoint find qlever /index -mindepth 1 -delete
	$(DC) start qlever
	@./Docker/scripts/wait-for-qlever.sh $(PROJECT_NAME)

# For a goal that rebuilds the graph stores next.
_wipe-unreadable-qlever-index:
ifneq ($(filter qlever,$(ACTIVE_PROFILES)),)
	@./Docker/scripts/wait-for-qlever.sh $(PROJECT_NAME); \
	if [ $$? -eq 2 ]; then $(MAKE) --no-print-directory _wipe-qlever-index; fi
endif

# A later make dev finds the wiped index readable, so it would not retry a refill that failed.
_reset-unreadable-qlever-index:
ifneq ($(filter qlever,$(ACTIVE_PROFILES)),)
	@./Docker/scripts/wait-for-qlever.sh $(PROJECT_NAME); \
	if [ $$? -eq 2 ]; then \
		$(MAKE) --no-print-directory reset-qlever \
			|| { echo "QLever's index is wiped but not refilled: run make reset-qlever once the cause is fixed." >&2; exit 1; }; \
	fi
endif

smoke-test: ## Hit the running wiki from outside and verify it responds (CI smoke test)
	bash Docker/tests/smoke.sh

# ---- Performance test data ---------------------------------------------------

# Build, benchmark and restore big synthetic wikis. Artifacts land in the gitignored perf/.
# Usage and caveats are in README.md#performance-test-data. perf-snapshot and perf-restore
# drive the containers, so unlike the other two they run on the host only.

PERF_DIR := perf
PERF_DUMP := $(PERF_DIR)/dump.xml
PERF_SNAPSHOT_DIR := $(PERF_DIR)/snapshot
PERF_SQL := $(PERF_SNAPSHOT_DIR)/mediawiki.sql
PERF_NEO := $(PERF_SNAPSHOT_DIR)/neo4j.dump

# `neo4j-admin database dump` and `load` refuse to touch a store the server has open, and
# Community Edition cannot take its database offline on its own, so both stop the neo
# container and run neo4j-admin in a one-off container on its volume. That container would
# start as root, while the server runs as neo4j. Loading as root leaves a store the server
# cannot write, which then fails to start, so neo4j-admin runs as the owning user.
NEO_ADMIN := $(DC) run --rm --no-deps -T --user neo4j neo neo4j-admin

NEO_PROBE := $(DC) exec -T neo cypher-shell -u $(NEO4J_USERNAME) -p $(NEO4J_PASSWORD) \
	-d neo4j 'RETURN 1' < /dev/null > /dev/null

# Shell fragments rather than targets of their own: make runs any recipe line that mentions
# $(MAKE) even under --dry-run, so recursing into a stop/start target would let
# `make -n perf-snapshot` truncate the snapshot and `make -n perf-restore` overwrite the live
# store for real.
NEO_STOP = $(DC) stop neo

# Neo4j starts even when the store it mounted is unusable, so wait until the database answers
# queries: a silently broken restore is worse than a failed one. The last probe keeps its error
# output, which says why.
NEO_START = $(DC) start neo > /dev/null \
	&& { for attempt in $$(seq 1 60); do $(NEO_PROBE) 2> /dev/null && break; sleep 2; done; $(NEO_PROBE); } \
	|| { echo "The neo4j database did not come back online." >&2; exit 1; }

.PHONY: perf-generate perf-import perf-snapshot perf-restore
.PHONY: _require-pages _require-snapshot _require-neo

_require-pages:
	@[ -n "$(pages)" ] || { echo "Usage: make perf-generate pages=N [subjects=10] [seed=1]" >&2; exit 1; }

# The snapshot targets act on the stack's neo container, which runs only when `services=` names it.
_require-neo:
	@docker ps -q --filter label=com.docker.compose.project=$(PROJECT_NAME) \
		--filter label=com.docker.compose.service=neo | grep -q . \
		|| { echo "This stack runs no Neo4j: start it with neo in services=, as in 'make dev services=qlever,neo'." >&2; exit 1; }

# Generated beside the final name and moved into place on success, for the same reason as the
# snapshot halves: the generator truncates its output at fopen and writes the header — which
# advertises the full intended page and Subject counts — before the first page. Writing straight
# to the final name would leave an abandoned or disk-full run as a truncated dump that perf-import's
# existence check accepts, and importDump then commits every complete page in it before failing.
perf-generate: _require-pages ## Generate a synthetic wiki XML dump (pages=N [subjects=10] [seed=1])
	@mkdir -p $(PERF_DIR)
ifeq ($(INSIDE_CONTAINER),1)
	@rm -f $(PERF_DUMP).part
	php ../../maintenance/run.php NeoWiki:GeneratePerformanceDump \
		--pages $(pages) \
		--subjects-per-page $(or $(subjects),10) \
		--seed $(or $(seed),1) \
		--output $(PERF_DUMP).part < /dev/null
	@mv $(PERF_DUMP).part $(PERF_DUMP)
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make perf-generate pages=$(pages) subjects=$(subjects) seed=$(seed)' < /dev/null
endif

perf-import: ## Import perf/dump.xml, reporting elapsed time and throughput
ifeq ($(INSIDE_CONTAINER),1)
	@set -e; \
	[ -f $(PERF_DUMP) ] || { echo "$(PERF_DUMP) not found; run 'make perf-generate pages=N' first." >&2; exit 1; }; \
	pages=$$(head -5 $(PERF_DUMP) | grep -o ' pages="[0-9]*"' | tr -dc 0-9); \
	subjects=$$(head -5 $(PERF_DUMP) | grep -o ' total-subjects="[0-9]*"' | tr -dc 0-9); \
	start=$$(date +%s.%N); \
	php ../../maintenance/run.php importDump --no-updates $(CURDIR)/$(PERF_DUMP) < /dev/null; \
	end=$$(date +%s.%N); \
	awk -v s=$$start -v e=$$end -v p="$$pages" -v n="$$subjects" 'BEGIN { \
		d = e - s; \
		printf "\nImported in %.1f s", d; \
		if ( p > 0 && d > 0 ) printf ": %d pages (%.2f/sec), %d Subjects (%.2f/sec)", p, p / d, n, n / d; \
		printf "\n"; \
	}'
else
	$(EXEC_MW) bash -c 'cd extensions/NeoWiki && make perf-import' < /dev/null
endif

# Both halves are written beside their final names and moved into place only once both are
# complete, so a run that fails or is interrupted leaves the previous snapshot untouched. A
# host-side redirect creates its file the moment the line starts, so writing straight to the
# final names would leave a truncated half that _require-snapshot accepts and perf-restore
# then loads over the live data.
#
# The moves sit inside the same shell as the dump, ahead of the EXIT trap that restarts Neo4j:
# `set -e` still skips them when a dump fails, but a restart that comes back unhealthy — the one
# thing the trap can fail on — then still fails the target without discarding a snapshot whose
# halves are both complete.
perf-snapshot: _require-neo ## Snapshot MariaDB + Neo4j into perf/snapshot/
	@mkdir -p $(PERF_SNAPSHOT_DIR)
	@rm -f $(PERF_SQL).part $(PERF_NEO).part
	$(DC) exec -T db mariadb-dump -u root -p$(MARIADB_ROOT_PASSWORD) \
		--single-transaction --add-drop-database --databases $(MARIADB_DATABASE) > $(PERF_SQL).part < /dev/null
	@set -e; \
		neo_start() { $(NEO_START); }; \
		trap neo_start EXIT; \
		$(NEO_STOP); \
		$(NEO_ADMIN) database dump neo4j --to-stdout > $(PERF_NEO).part < /dev/null; \
		mv $(PERF_SQL).part $(PERF_SQL); \
		mv $(PERF_NEO).part $(PERF_NEO)
	@echo "Snapshot written to $(PERF_SNAPSHOT_DIR)/"

_require-snapshot:
	@[ -s $(PERF_SQL) ] && [ -s $(PERF_NEO) ] \
		|| { echo "No snapshot in $(PERF_SNAPSHOT_DIR)/; run 'make perf-snapshot' first." >&2; exit 1; }

perf-restore: _require-snapshot _require-neo ## Restore perf/snapshot/, replacing this stack's MariaDB and Neo4j data
	$(DC) exec -T db mariadb -u root -p$(MARIADB_ROOT_PASSWORD) < $(PERF_SQL)
	@set -e; \
		neo_start() { $(NEO_START); }; \
		trap neo_start EXIT; \
		$(NEO_STOP); \
		$(NEO_ADMIN) database load neo4j --from-stdin --overwrite-destination < $(PERF_NEO)
	@echo "Restored. Run 'make update-dot-php' to bring the MediaWiki schema up to date with this checkout."

# ---- Production image --------------------------------------------------------

.PHONY: wiki-production-image
wiki-production-image: _require-image-tag ## Build the prebuilt ghcr image
	docker build Docker --file Docker/Dockerfile --pull --target final-mw -t "$(DEMO_IMAGE):$$NEOWIKI_IMAGE_TAG"
