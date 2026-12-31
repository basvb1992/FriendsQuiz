targetScope = 'resourceGroup'

@description('Globally unique App Service name.')
@minLength(3)
@maxLength(50)
param appName string

param location string = resourceGroup().location
param tenantId string = tenant().tenantId
param hostEntraClientId string
param hostObjectIds string

@secure()
param hostEntraClientSecret string

@description('Google Cast application ID (8 characters) of the Chromecast receiver. Empty keeps the Cast button off.')
@maxLength(8)
param castApplicationId string = ''

var castSettings = empty(castApplicationId) ? [] : [
  { name: 'Cast__ApplicationId', value: castApplicationId }
]

@description('Turns the nightly table backup on in the app (FRIENDSQUIZ_BACKUP_ENABLED). The container, the protection and the role assignment of backup.bicep are always deployed; they change nothing until the app runs with the switch on.')
param backupEnabled bool = false

var backupSettings = backupEnabled ? [
  { name: 'FRIENDSQUIZ_BACKUP_ENABLED', value: 'true' }
] : []

var tableContributor = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3')

resource store 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'fq${uniqueString(resourceGroup().id, appName)}'
  location: location
  kind: 'StorageV2'
  sku: {
    name: 'Standard_LRS'
  }
  properties: {
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    defaultToOAuthAuthentication: true
  }
}

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: '${appName}-plan'
  location: location
  kind: 'linux'
  sku: {
    name: 'B1'
    capacity: 1
  }
  properties: {
    reserved: true
  }
}

resource site 'Microsoft.Web/sites@2024-04-01' = {
  name: appName
  location: location
  kind: 'app,linux'
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    httpsOnly: true
    serverFarmId: plan.id
    siteConfig: {
      linuxFxVersion: 'DOTNETCORE|10.0'
      alwaysOn: true
      http20Enabled: true
      webSocketsEnabled: true
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      scmMinTlsVersion: '1.2'
      healthCheckPath: '/health'
      appSettings: concat([
        { name: 'ASPNETCORE_ENVIRONMENT', value: 'Production' }
        { name: 'ASPNETCORE_FORWARDEDHEADERS_ENABLED', value: 'true' }
        { name: 'FRIENDSQUIZ_TABLE_ENDPOINT', value: store.properties.primaryEndpoints.table }
        { name: 'FRIENDSQUIZ_ENTRA_TENANT', value: tenantId }
        { name: 'FRIENDSQUIZ_HOST_OBJECT_IDS', value: hostObjectIds }
        { name: 'FRIENDSQUIZ_ENTRA_CLIENT_SECRET', value: hostEntraClientSecret }
        { name: 'WEBSITE_RUN_FROM_PACKAGE', value: '1' }
      ], castSettings, backupSettings)
    }
  }
}

resource auth 'Microsoft.Web/sites/config@2022-09-01' = {
  name: 'authsettingsV2'
  parent: site
  properties: {
    platform: { enabled: true }
    globalValidation: {
      requireAuthentication: false
      unauthenticatedClientAction: 'AllowAnonymous'
    }
    httpSettings: { requireHttps: true }
    identityProviders: {
      azureActiveDirectory: {
        enabled: true
        registration: {
          openIdIssuer: uri(environment().authentication.loginEndpoint, '${tenantId}/v2.0')
          clientId: hostEntraClientId
          clientSecretSettingName: 'FRIENDSQUIZ_ENTRA_CLIENT_SECRET'
        }
      }
    }
    login: { tokenStore: { enabled: false } }
  }
}

resource storageAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(store.id, site.id, tableContributor)
  scope: store
  properties: {
    principalId: site.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: tableContributor
  }
}

// The private backups container, its soft delete, versioning and 45-day lifecycle rule, the CanNotDelete lock on the account and the
// Storage Blob Data Contributor role of the app on that container. The same template can be deployed on its own to an existing app.
module backup 'backup.bicep' = {
  name: 'backup'
  params: {
    appName: appName
    storageAccountName: store.name
  }
  dependsOn: [ site ]
}

resource scmCredentials 'Microsoft.Web/sites/basicPublishingCredentialsPolicies@2024-04-01' = {
  parent: site
  name: 'scm'
  properties: { allow: false }
}

resource ftpCredentials 'Microsoft.Web/sites/basicPublishingCredentialsPolicies@2024-04-01' = {
  parent: site
  name: 'ftp'
  properties: { allow: false }
}

output appUrl string = 'https://${site.properties.defaultHostName}'
output appResourceId string = site.id
