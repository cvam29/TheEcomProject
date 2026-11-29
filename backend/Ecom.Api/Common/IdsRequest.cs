using System.ComponentModel.DataAnnotations;

namespace Ecom.Api.Common;

public record IdsRequest([Required] Guid[] Ids);
