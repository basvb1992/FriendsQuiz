targetScope = 'resourceGroup'

@description('Existing Friends Quiz App Service with a system-assigned managed identity.')
param appName string

@description('Data geography shared by both communication resources.')
param dataLocation string = 'Europe'

var suffix = uniqueString(resourceGroup().id, appName)

resource app 'Microsoft.Web/sites@2025-03-01' existing = {
  name: appName
}

resource email 'Microsoft.Communication/emailServices@2026-03-18' = {
  name: 'fq-email-${suffix}'
  location: 'global'
  properties: {
    dataLocation: dataLocation
  }
}

resource domain 'Microsoft.Communication/emailServices/domains@2026-03-18' = {
  parent: email
  name: 'AzureManagedDomain'
  location: 'global'
  properties: {
    domainManagement: 'AzureManaged'
    userEngagementTracking: 'Disabled'
  }
}

resource communication 'Microsoft.Communication/communicationServices@2026-03-18' = {
  name: 'fq-acs-${suffix}'
  location: 'global'
  properties: {
    dataLocation: dataLocation
    disableLocalAuth: true
    // The existing app has no private egress for ACS. Require Entra authentication on the HTTPS endpoint.
    publicNetworkAccess: 'Enabled'
    linkedDomains: [domain.id]
  }
}

resource mailRole 'Microsoft.Authorization/roleDefinitions@2022-04-01' = {
  name: guid(resourceGroup().id, appName, 'FriendsQuiz-Email-Sdk')
  properties: {
    roleName: 'Friends Quiz Email SDK (${suffix})'
    description: 'Communication Service access required by the ACS Email SDK managed identity flow.'
    type: 'CustomRole'
    assignableScopes: [resourceGroup().id]
    permissions: [
      {
        actions: [
          'Microsoft.Communication/CommunicationServices/Read'
          'Microsoft.Communication/CommunicationServices/Write'
        ]
      }
    ]
  }
}

resource mailAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(communication.id, app.id, mailRole.id)
  scope: communication
  properties: {
    principalId: app.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: mailRole.id
  }
}

output endpoint string = 'https://${communication.properties.hostName}'
output sender string = 'DoNotReply@${domain.properties.mailFromSenderDomain}'
output publicOrigin string = 'https://${app.properties.defaultHostName}'
