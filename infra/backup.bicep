targetScope = 'resourceGroup'

@description('Name of the existing App Service. Its managed identity gets access to the backup container.')
@minLength(3)
@maxLength(50)
param appName string

@description('Name of the storage account. Empty derives the name that main.bicep gives the account of this app.')
param storageAccountName string = ''

@description('Private blob container that holds the nightly table export.')
param containerName string = 'backups'

@description('Days that a deleted blob or container can still be recovered.')
@minValue(1)
@maxValue(365)
param softDeleteDays int = 14

@description('Days after which the lifecycle rule removes backup blobs, their versions and their snapshots. Keep it above the retention of the app (FRIENDSQUIZ_BACKUP_RETENTION_DAYS, 35 by default).')
@minValue(2)
param expireAfterDays int = 45

@description('Puts a CanNotDelete lock on the storage account, so the account and its containers cannot be removed by accident.')
param protectAccount bool = true

var storageName = empty(storageAccountName) ? 'fq${uniqueString(resourceGroup().id, appName)}' : storageAccountName
var blobContributor = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029c9fe')

resource site 'Microsoft.Web/sites@2024-04-01' existing = {
  name: appName
}

resource store 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: storageName
}

resource blobs 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: store
  name: 'default'
  properties: {
    deleteRetentionPolicy: {
      enabled: true
      days: softDeleteDays
    }
    containerDeleteRetentionPolicy: {
      enabled: true
      days: softDeleteDays
    }
    isVersioningEnabled: true
  }
}

resource backups 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobs
  name: containerName
  properties: {
    publicAccess: 'None'
  }
}

// Only the files of the nightly run start with the year; the lock blob of the exporter (locks/) is left alone.
resource lifecycle 'Microsoft.Storage/storageAccounts/managementPolicies@2023-05-01' = {
  parent: store
  name: 'default'
  dependsOn: [ blobs ]
  properties: {
    policy: {
      rules: [
        {
          name: 'expire-backups'
          enabled: true
          type: 'Lifecycle'
          definition: {
            filters: {
              blobTypes: [ 'blockBlob' ]
              prefixMatch: [ '${containerName}/20' ]
            }
            actions: {
              baseBlob: { delete: { daysAfterModificationGreaterThan: expireAfterDays } }
              snapshot: { delete: { daysAfterCreationGreaterThan: expireAfterDays } }
              version: { delete: { daysAfterCreationGreaterThan: expireAfterDays } }
            }
          }
        }
      ]
    }
  }
}

resource backupAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(backups.id, site.id, blobContributor)
  scope: backups
  properties: {
    principalId: site.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: blobContributor
  }
}

resource accountLock 'Microsoft.Authorization/locks@2020-05-01' = if (protectAccount) {
  name: 'protect-${storageName}'
  scope: store
  dependsOn: [ backups, lifecycle, backupAccess ]
  properties: {
    level: 'CanNotDelete'
    notes: 'Holds the tables and the nightly backups of Roundmates. Remove the lock deliberately before deleting the account.'
  }
}

output backupContainerUrl string = '${store.properties.primaryEndpoints.blob}${containerName}'
