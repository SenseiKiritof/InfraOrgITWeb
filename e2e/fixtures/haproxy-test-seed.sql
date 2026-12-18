-- Minimal topology for the HAProxy e2e specs on a clean database.
-- Base data has no Providers, ProviderEnvironments, Servers or groups, so
-- admin (SystemAdmin only, RBAC D7 = B) cannot create a server or an HAProxy
-- instance. The specs register the haproxy-test instance through the API,
-- which encrypts the credential with the local key; this seed only provides
-- the server and the ServerAdmin grant. Fixed IDs keep the seed idempotent.
INSERT IGNORE INTO `Providers` (`Id`, `Name`, `CreatedAt`, `UpdatedAt`, `Version`)
VALUES (900001, 'e2e-haproxy', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), 0);

INSERT IGNORE INTO `ProviderEnvironments` (`Id`, `ProviderId`, `EnvironmentDefinitionId`, `CreatedAt`, `UpdatedAt`, `Version`)
VALUES (900001, 900001, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), 0);

INSERT IGNORE INTO `Servers` (`Id`, `ProviderEnvironmentId`, `Name`, `IpAddress`, `Hostname`, `SshPort`, `CreatedAt`, `UpdatedAt`, `Version`)
VALUES (900001, 900001, 'e2e-haproxy', '127.0.0.1', 'localhost', 22, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), 0);

INSERT IGNORE INTO `Groups` (`Id`, `Name`, `CreatedAt`, `UpdatedAt`, `Version`)
VALUES (900001, 'e2e-haproxy', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), 0);

INSERT IGNORE INTO `GroupUser` (`GroupsId`, `UsersId`)
VALUES (900001, -1);

INSERT IGNORE INTO `ProviderEnvironmentGroupRoles` (`Id`, `ProviderEnvironmentId`, `GroupId`, `RoleId`, `CreatedAt`, `UpdatedAt`, `Version`)
VALUES (900001, 900001, 900001, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), 0);
