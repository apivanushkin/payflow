# A-05. Спецификация смарт-контракта LoanRegistry

**Спринт:** 1 · **История:** A-05 · **Статус:** черновик на ревью
**Основа:** [A-04 архитектура](A-04-architecture.md) · **Покрывает истории:** US-01, US-02, US-03, US-04, US-05, US-06, US-07, US-08

`LoanRegistry` — реестр займов и кредитной истории клиентов. Он **не хранит деньги**: движение средств добавляется в спринте 3 через `LendingPool` (см. раздел 8).

## 1. Единицы измерения

- Суммы хранятся в минимальных единицах стейблкоина. USDC и тестовый tUSD имеют **6 знаков после запятой**, поэтому `50 USD = 50_000_000`.
- Время — Unix timestamp в секундах (`block.timestamp`).
- Комиссия задаётся в базисных пунктах: `500 bps = 5%`.

## 2. Данные

### Статусы займа

```mermaid
stateDiagram-v2
    [*] --> Active: registerLoan
    Active --> Active: recordRepayment (частично)
    Active --> Repaid: recordRepayment (полностью)
    Active --> Defaulted: markDefaulted (после dueDate)
    Defaulted --> Defaulted: recordRepayment (частично)
    Defaulted --> Repaid: recordRepayment (полностью — взыскание)
    Repaid --> [*]
```

`enum LoanStatus { None, Active, Repaid, Defaulted }` — значение `None` означает, что займа не существует.

**Открытый займ** — займ в статусе `Active` или `Defaulted`. Дефолтный займ остаётся долгом клиента и продолжает блокировать новые займы.

### Структуры

| Структура | Поле | Тип | Описание |
|---|---|---|---|
| `Loan` | `borrowerHash` | `bytes32` | Псевдонимный ID клиента (см. A-04, раздел 4) |
| | `borrower` | `address` | Кошелёк заёмщика |
| | `lender` | `address` | Кто выдал займ (кошелёк оператора, позже — контракт пула) |
| | `principal` | `uint128` | Сумма займа |
| | `totalDue` | `uint128` | К возврату: `principal + fee` |
| | `repaid` | `uint128` | Сколько уже погашено |
| | `issuedAt` | `uint64` | Время выдачи |
| | `dueDate` | `uint64` | Срок погашения |
| | `status` | `LoanStatus` | Статус |
| `BorrowerState` | `openLoans` | `uint32` | Число открытых займов клиента |
| | `outstanding` | `uint128` | Непогашенный долг клиента по открытым займам |
| | `totalLoans` | `uint32` | Сколько займов клиент брал за всё время |
| `Limits` | `minPrincipal` / `maxPrincipal` | `uint128` | Диапазон суммы займа |
| | `maxOutstanding` | `uint128` | Максимальный долг клиента (US-04) |
| | `maxOpenLoans` | `uint32` | Максимум открытых займов (US-03: `1`) |
| | `maxTerm` | `uint32` | Максимальный срок займа, секунды |
| | `feeBps` | `uint16` | Фиксированная комиссия за займ |
| `Stats` | `totalLoans`, `activeLoans`, `repaidLoans`, `defaultedLoans` | `uint256` | Счётчики займов (`defaultedLoans` — сейчас в дефолте) |
| | `totalPrincipalIssued`, `totalRepaid` | `uint256` | Накопленные суммы |
| | `outstanding`, `defaultedOutstanding` | `uint256` | Текущий долг всего и в дефолте |

### Параметры по умолчанию

| Параметр | Значение | Откуда |
|---|---|---|
| `minPrincipal` | 50 USD | Условие кейса |
| `maxPrincipal` | 500 USD | Условие кейса |
| `maxOutstanding` | 600 USD | Займ 500 USD плюс комиссия 5% должен проходить |
| `maxOpenLoans` | 1 | Режим «нет нового займа при активном» (US-03) |
| `maxTerm` | 90 дней | Допущение: доход фрилансера ожидается в пределах квартала |
| `feeBps` | 500 (5%) | Допущение; верхняя граница в коде — 30% |

Два режима защиты от двойного кредитования задаются параметрами без изменения кода:
- **Строгий** (по умолчанию): `maxOpenLoans = 1`.
- **Лимитный**: например, `maxOpenLoans = 3`, `maxOutstanding = 600 USD`.

## 3. Роли

| Роль | Кто | Функции |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | Администратор PayFlow (в продуктиве — мультиподпись) | `setLimits`, `grantRole`, `revokeRole` |
| `LENDER_ROLE` | Спринт 2 — кошелёк оператора; спринт 3 — контракт `LendingPool` | `registerLoan`, `recordRepayment`, `markDefaulted` |
| Все | Инвесторы, аудитор, другие кредиторы, заёмщики | Все `view`-функции |

Кредитор может проводить погашения и дефолт **только по своим займам** (`loan.lender == msg.sender`).

## 4. Функции

### Изменяющие состояние

| Функция | Доступ | Проверки (порядок) | Эффект | Событие |
|---|---|---|---|---|
| `registerLoan(bytes32 borrowerHash, address borrower, uint128 principal, uint64 dueDate) → uint256 loanId` | `LENDER_ROLE` | 1) `borrowerHash ≠ 0`; 2) `borrower ≠ 0`; 3) `min ≤ principal ≤ max`; 4) `now < dueDate ≤ now + maxTerm`; 5) `openLoans < maxOpenLoans`; 6) `outstanding + totalDue ≤ maxOutstanding` | Новый займ `Active`, `totalDue = principal × (1 + feeBps/10000)`; обновлены состояние клиента и статистика | `LoanIssued` |
| `recordRepayment(uint256 loanId, uint128 amount) → uint128 remaining` | `LENDER_ROLE`, кредитор займа | 1) займ существует; 2) вызывающий — его кредитор; 3) `amount > 0`; 4) статус `Active` или `Defaulted`; 5) `amount ≤ totalDue − repaid` | `repaid += amount`; при полном погашении статус `Repaid`, `openLoans − 1` | `LoanRepaid`; при полном погашении ещё `LoanClosed` |
| `markDefaulted(uint256 loanId)` | `LENDER_ROLE`, кредитор займа | 1) займ существует; 2) вызывающий — его кредитор; 3) статус `Active`; 4) `now > dueDate` | Статус `Defaulted`; статистика дефолтов | `LoanDefaulted` |
| `setLimits(Limits newLimits)` | `DEFAULT_ADMIN_ROLE` | `0 < min ≤ max ≤ maxOutstanding`, `maxOpenLoans > 0`, `maxTerm > 0`, `feeBps ≤ 3000` | Новые параметры; уже выданные займы не меняются | `LimitsUpdated` |

В реестре **нет функций удаления и изменения суммы займа**. Это и есть защита от подделки: исправить ошибку можно только новой транзакцией, которая останется в истории.

### Только чтение (view)

| Функция | Возвращает | История |
|---|---|---|
| `getLoan(uint256 loanId)` | `Loan` (revert, если не существует) | US-07 |
| `getBorrowerLoans(bytes32 borrowerHash)` | `Loan[]` — вся история клиента | US-07 |
| `getBorrowerLoanIds(bytes32 borrowerHash)` | `uint256[]` | US-07 |
| `getBorrowerState(bytes32 borrowerHash)` | `BorrowerState` | US-03, US-04, US-07 |
| `canBorrow(bytes32 borrowerHash, uint128 principal)` | `bool` — пройдёт ли новый займ по лимитам клиента | US-03, US-04 (удобно для бэкенда и интерфейса) |
| `getPoolStats()` | `Stats` | US-08 |
| `loanCount()` | `uint256` | — |
| `limits()` | текущие параметры | — |

## 5. События

| Событие | Параметры (`indexed` отмечены *) | Когда |
|---|---|---|
| `LoanIssued` | `loanId*`, `borrowerHash*`, `borrower`, `lender*`, `principal`, `totalDue`, `dueDate` | Выдача |
| `LoanRepaid` | `loanId*`, `amount`, `remaining` | Каждое погашение |
| `LoanClosed` | `loanId*`, `borrowerHash*` | Полное погашение |
| `LoanDefaulted` | `loanId*`, `borrowerHash*`, `outstanding` | Признание дефолта |
| `LimitsUpdated` | `newLimits` | Смена параметров |
| `RoleGranted` / `RoleRevoked` | из OpenZeppelin `AccessControl` | Смена ролей |

По событиям инвестор или аудитор восстанавливает полную историю без доверия к PayFlow (US-09).

## 6. Ошибки

Используются custom errors: дешевле по газу и понятнее в интерфейсе, чем строки.

| Ошибка | Когда |
|---|---|
| `InvalidBorrowerHash()` / `InvalidBorrowerAddress()` | Пустой ID или адрес |
| `PrincipalOutOfRange(principal, min, max)` | Сумма вне диапазона |
| `InvalidDueDate(dueDate)` | Срок в прошлом или больше `maxTerm` |
| `OpenLoanLimitReached(borrowerHash, openLoans)` | У клиента уже есть открытый займ — **двойное кредитование** |
| `OutstandingLimitExceeded(borrowerHash, outstanding, requested, limit)` | Превышен лимит долга |
| `LoanNotFound(loanId)` | Займа нет |
| `NotLoanLender(loanId, caller)` | Чужой займ |
| `ZeroAmount()` | Погашение на 0 |
| `LoanNotOpen(loanId, status)` | Погашение или дефолт закрытого займа |
| `RepaymentExceedsDebt(loanId, amount, remaining)` | Переплата |
| `LoanNotOverdue(loanId, dueDate)` | Дефолт до наступления срока |
| `InvalidLimits()` | Некорректные параметры |
| `InvalidAdminAddress()` | Нулевой адрес администратора при деплое |
| `AccessControlUnauthorizedAccount(account, role)` | Нет роли (OpenZeppelin) |

## 7. Бизнес-правила → тесты (основа для спринта 2)

| # | Правило | Позитивный тест | Негативный тест |
|---|---|---|---|
| BR-1 | Сумма 50–500 USD | 50 и 500 проходят | 49,99 и 500,01 → `PrincipalOutOfRange` |
| BR-2 | Срок в будущем, не дольше 90 дней | 30 дней проходит | Прошлое, 91 день → `InvalidDueDate` |
| BR-3 | Один открытый займ (строгий режим) | После полного погашения новый займ разрешён | Второй займ при активном → `OpenLoanLimitReached`; **тот же hash с другим кошельком** → тоже отказ |
| BR-4 | Лимит долга (лимитный режим) | 2 займа в пределах лимита | Третий сверх лимита → `OutstandingLimitExceeded` |
| BR-5 | Дефолт блокирует новые займы | Взыскание дефолта → статус `Repaid`, новый займ разрешён | Новый займ при дефолте → отказ |
| BR-6 | Частичное погашение | `remaining` уменьшается, статус `Active` | Переплата → `RepaymentExceedsDebt`; погашение `Repaid`-займа → `LoanNotOpen` |
| BR-7 | Дефолт только после срока | После `dueDate` → `Defaulted` | До срока → `LoanNotOverdue` |
| BR-8 | Роли | Оператор выдаёт займ | Без роли → `AccessControlUnauthorizedAccount`; чужой кредитор → `NotLoanLender` |
| BR-9 | Статистика сходится | Сумма по событиям = `getPoolStats()` | — |

## 8. Расширение в спринте 3 (для справки)

`LendingPool` получает `LENDER_ROLE` в реестре и добавляет движение денег:
- `deposit` / `withdraw` — для инвесторов;
- `issueLoan` — вызывает `registry.registerLoan`, затем `token.transfer(borrower, principal)`;
- `repay` — вызывает `registry.recordRepayment`, затем `token.transferFrom(borrower, pool, amount)`.

Погашение тогда инициирует сам заёмщик (US-02 в полном виде). В спринте 2 погашение фиксирует оператор после получения платежа.

## 9. Изменения в бэклоге по итогам спецификации

- US-01: функция в реестре называется `registerLoan`, `issueLoan` останется в `LendingPool`.
- US-02: в спринте 2 погашение фиксирует оператор (`recordRepayment`); погашение самим заёмщиком — в спринте 3 вместе с US-11.
- US-06: роли `DEFAULT_ADMIN_ROLE` и `LENDER_ROLE` (вместо `ADMIN` / `OPERATOR`).
- US-07: добавлена `canBorrow` — бэкенд проверяет клиента до отправки транзакции.
- US-08: часть логики пула (дефолт, статистика) уже в реестре; US-05 можно делать в спринте 2, если хватит ёмкости.
